import { createOAuthStore } from '@ops/adapter-payload'
import { resolveAccessToken, type MemberTokenStore } from '@ops/module-identity'
import type { Payload } from 'payload'
import type { User } from '../../payload-types'
import { actionError } from '../action-result'

const SECRET_BYTES = 24
const MAX_TOKENS = 10
const TOUCH_AFTER_MS = 60 * 60 * 1000
const PREFIX = 'ops_'
const READ_METHODS = new Set(['GET', 'HEAD'])

/** A stored token: the secret itself is never kept, only its SHA-256. Older tokens lack `expiresAt` and `readOnly`. */
interface StoredToken {
  readonly id: string
  readonly name: string
  readonly hash: string
  readonly createdAt: number
  readonly lastUsedAt: number | null
  readonly expiresAt?: number | null
  readonly readOnly?: boolean
}

/** What the Profile page and the members API may show about a token. */
export interface ApiTokenSummary {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly lastUsedAt: number | null
  readonly expiresAt: number | null
  readonly readOnly: boolean
}

/** The token a request authenticated with. */
export interface ApiTokenFlags {
  readonly id: string
  readonly readOnly: boolean
}

/** A token-authenticated user, carrying the flags of the token used. */
export type TokenUser = User & { readonly apiToken: ApiTokenFlags }

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')

async function sha256(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))
}

function storedOf(user: User): StoredToken[] {
  const raw: unknown = user.apiTokens
  return Array.isArray(raw)
    ? raw.filter(
        (item): item is StoredToken =>
          typeof item === 'object' && item !== null && typeof (item as StoredToken).hash === 'string',
      )
    : []
}

// writes only the api_tokens column; the full update operation re-reads and re-validates the whole user
async function save(payload: Payload, userId: string, tokens: readonly StoredToken[]): Promise<void> {
  await payload.db.updateOne({
    collection: 'users',
    id: userId,
    data: { apiTokens: [...tokens] },
    returning: false,
  })
}

const load = (payload: Payload, userId: string): Promise<User> =>
  payload.findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true })

const summaryOf = (token: StoredToken): ApiTokenSummary => ({
  id: token.id,
  name: token.name,
  createdAt: token.createdAt,
  lastUsedAt: token.lastUsedAt,
  expiresAt: token.expiresAt ?? null,
  readOnly: token.readOnly === true,
})

type TokenDraft = Readonly<{ name: string; expiresAt?: number | null; readOnly?: boolean }>

const summariesOf = (user: User): ApiTokenSummary[] =>
  storedOf(user)
    .map(summaryOf)
    .toSorted((a, b) => b.createdAt - a.createdAt)

async function addToken(
  payload: Payload,
  user: User,
  draft: TokenDraft,
): Promise<{ id: string; token: string } | null> {
  const tokens = storedOf(user)
  if (tokens.length >= MAX_TOKENS) return null
  const secret = hex(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)))
  const record: StoredToken = {
    id: crypto.randomUUID(),
    name: draft.name,
    hash: await sha256(secret),
    createdAt: Date.now(),
    lastUsedAt: null,
    expiresAt: draft.expiresAt ?? null,
    readOnly: draft.readOnly === true,
  }
  await save(payload, user.id, [...tokens, record])
  return { id: record.id, token: `${PREFIX}${user.id}.${secret}` }
}

async function removeToken(payload: Payload, user: User, tokenId: string): Promise<boolean> {
  const tokens = storedOf(user)
  const kept = tokens.filter((token) => token.id !== tokenId)
  if (kept.length === tokens.length) return false
  await save(payload, user.id, kept)
  return true
}

/** The user's tokens without their hashes, newest first. */
export async function listApiTokens(payload: Payload, userId: string): Promise<ApiTokenSummary[]> {
  return summariesOf(await load(payload, userId))
}

/** Makes a token; this is the only time its secret is visible. `null` when the user has too many. */
export async function createApiToken(
  payload: Payload,
  input: TokenDraft & { userId: string },
): Promise<{ id: string; token: string } | null> {
  return addToken(payload, await load(payload, input.userId), input)
}

/** Removes a token; it stops working at once. `false` when the user has no such token. */
export async function revokeApiToken(payload: Payload, input: { userId: string; tokenId: string }): Promise<boolean> {
  return removeToken(payload, await load(payload, input.userId), input.tokenId)
}

const missing = (error: unknown): undefined => {
  if (error instanceof Error && error.name === 'NotFound') return undefined
  throw error
}

/** Token storage for the identity module's member token commands: one read per command. */
export function memberTokenStore(payload: Payload): MemberTokenStore {
  return {
    forMember: async (memberId) => {
      const user = await load(payload, memberId).catch(missing)
      if (user === undefined) return undefined
      return {
        member: { role: user.role, kind: user.kind, active: user.active === true },
        list: () => summariesOf(user),
        create: (draft) => addToken(payload, user, draft),
        revoke: (tokenId) => removeToken(payload, user, tokenId),
      }
    },
  }
}

function parse(token: string): { userId: string; secret: string } | null {
  const match = /^ops_(?<userId>[0-9a-f-]{36})\.(?<secret>[0-9a-f]{48})$/u.exec(token)
  return match?.groups === undefined ? null : { userId: match.groups.userId, secret: match.groups.secret }
}

const expired = (token: StoredToken, now: number): boolean =>
  typeof token.expiresAt === 'number' && token.expiresAt <= now

/** An OAuth access token's member, with one extra read; `readOnly` comes from a `read_only` grant. */
async function oauthTokenUser(payload: Payload, user: User, token: string): Promise<TokenUser | null> {
  const grant = await resolveAccessToken({ store: createOAuthStore(payload), now: Date.now }, token)
  return grant !== null && String(grant.userId) === user.id
    ? { ...user, apiToken: { id: 'oauth', readOnly: grant.readOnly } }
    : null
}

/** The active user a token belongs to, with the token's flags; null for an unknown, expired, revoked or malformed one. */
export async function userForApiToken(payload: Payload, token: string): Promise<TokenUser | null> {
  const parsed = parse(token)
  if (parsed === null) return null
  const user = await load(payload, parsed.userId).catch(() => null)
  if (user?.active !== true) return null
  const hash = await sha256(parsed.secret)
  const tokens = storedOf(user)
  const found = tokens.find((candidate) => candidate.hash === hash)
  const now = Date.now()
  if (found === undefined) return oauthTokenUser(payload, user, token)
  if (expired(found, now)) return null
  if (found.lastUsedAt === null || now - found.lastUsedAt > TOUCH_AFTER_MS) {
    await save(
      payload,
      user.id,
      tokens.map((candidate) => (candidate.id === found.id ? { ...candidate, lastUsedAt: now } : candidate)),
    )
  }
  return { ...user, apiToken: { id: found.id, readOnly: found.readOnly === true } }
}

/** True when a read-only token tries anything but GET or HEAD. */
function isReadOnlyViolation(method: string, token: ApiTokenFlags | undefined): boolean {
  return token?.readOnly === true && !READ_METHODS.has(method.toUpperCase())
}

/** apiRoute and routes that call `userForApiToken` directly: the 403 to send when a read-only token writes, else undefined. */
export function readOnlyTokenRejection(
  request: Request,
  user: { readonly apiToken?: ApiTokenFlags },
): Response | undefined {
  return isReadOnlyViolation(request.method, user.apiToken)
    ? Response.json(actionError('FORBIDDEN', 'This token is read-only.'), { status: 403 })
    : undefined
}
