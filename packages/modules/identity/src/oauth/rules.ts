import { err, ok } from '@ops/kernel'
import type { OAuthErrorCode, OAuthResult, OAuthScope } from './ports'

/** Lifetimes and limits of the authorization server. */
export const OAUTH_LIMITS = {
  codeTtlMs: 5 * 60 * 1000,
  accessTtlMs: 60 * 60 * 1000,
  refreshTtlMs: 30 * 24 * 60 * 60 * 1000,
  maxClients: 200,
  unusedClientMs: 24 * 60 * 60 * 1000,
  retiredRefreshKept: 20,
} as const

/** Scopes in the order discovery lists them. */
export const OAUTH_SCOPES: readonly OAuthScope[] = ['full_access', 'read_only']

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const MAX_URI_LENGTH = 2000

/** A failed protocol step with an RFC 6749 error code. */
export const oauthError = <T>(code: OAuthErrorCode, description: string): OAuthResult<T> => err({ code, description })

function parseUrl(value: string): URL | null {
  if (value.length > MAX_URI_LENGTH) return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/** True for an https URL, or an http loopback URL, with no fragment and no credentials. */
export function isSafeClientUrl(value: string): boolean {
  const url = parseUrl(value)
  if (url === null || value.includes('#') || url.username !== '' || url.password !== '') return false
  if (url.protocol === 'https:') return url.hostname !== ''
  return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}

/** The registered redirect URI the request names, matched as an exact string; never a prefix. */
export function matchRedirectUri(registered: readonly string[], requested: string | undefined): string | null {
  if (requested === undefined) return registered.length === 1 ? (registered[0] ?? null) : null
  return registered.includes(requested) ? requested : null
}

/** The scope a space-delimited request asks for; absent means full access. */
export function scopeOf(requested: string | undefined): OAuthResult<OAuthScope> {
  const parts = (requested ?? '').split(' ').filter((part) => part !== '')
  if (parts.some((part) => !OAUTH_SCOPES.includes(part as OAuthScope)))
    return oauthError('invalid_scope', 'Use full_access or read_only.')
  return ok(parts.length === 0 || parts.includes('full_access') ? 'full_access' : 'read_only')
}

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

const digest = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

/** SHA-256 in hex: how every code and token secret is stored. */
export async function hashSecret(secret: string): Promise<string> {
  return hex(await digest(secret))
}

/** 24 random bytes as 48 hex characters, the secret format of `ops_` tokens. */
export const newSecret = (): string => hex(crypto.getRandomValues(new Uint8Array(24)))

/** RFC 7636 S256: the verifier's SHA-256, base64url-encoded, equals the challenge sent with the authorization. */
export async function pkceMatches(verifier: string, challenge: string): Promise<boolean> {
  return base64url(await digest(verifier)) === challenge
}

const ID = '[0-9a-f-]{36}'
const SECRET = '[0-9a-f]{48}'
const CODE = new RegExp(`^opc_(?<id>${ID})\\.(?<secret>${SECRET})$`, 'u')
const REFRESH = new RegExp(`^opr_(?<id>${ID})\\.(?<secret>${SECRET})$`, 'u')
const ACCESS = new RegExp(`^ops_${ID}\\.(?<secret>${SECRET})$`, 'u')

/** Token formats: the grant id travels in codes and refresh tokens; access tokens keep the personal token format. */
export const TOKEN_FORMAT = {
  code: (grantId: string, secret: string) => `opc_${grantId}.${secret}`,
  refresh: (grantId: string, secret: string) => `opr_${grantId}.${secret}`,
  access: (userId: string, secret: string) => `ops_${userId}.${secret}`,
}

/** Splits a code or refresh token into its grant id and secret. */
export function parseGrantToken(kind: 'code' | 'refresh', token: string): { id: string; secret: string } | null {
  const match = (kind === 'code' ? CODE : REFRESH).exec(token)
  const [, id, secret] = match ?? []
  return id === undefined || secret === undefined ? null : { id, secret }
}

/** The secret of an `ops_` access token. */
export const accessSecretOf = (token: string): string | null => ACCESS.exec(token)?.[1] ?? null
