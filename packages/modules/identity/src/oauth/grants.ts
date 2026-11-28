import { domainError, err, invalidInput, ok, type Id, type Result } from '@ops/kernel'
import type { OAuthDeps, OAuthGrant, OAuthPerson, OAuthScope, OAuthStore } from './ports'
import { accessSecretOf, hashSecret, parseGrantToken } from './rules'
import { oauthGrantIdSchema, revokeTokenSchema } from './schema'
import type { TokenDeps } from './token'

/** The grant a token proves possession of: a current or retired refresh token, a code, or an access token. */
async function grantForToken(store: OAuthStore, token: string): Promise<OAuthGrant | undefined> {
  const access = accessSecretOf(token)
  if (access !== null) return store.findGrantByAccessHash(await hashSecret(access))
  const parsed = parseGrantToken('refresh', token) ?? parseGrantToken('code', token)
  if (parsed === null) return undefined
  const [grant, hash] = await Promise.all([store.getGrant(parsed.id), hashSecret(parsed.secret)])
  const known = grant !== undefined && [grant.refreshHash, grant.codeHash, ...grant.retiredRefreshHashes].includes(hash)
  return known ? grant : undefined
}

/**
 * RFC 7009 revocation: any token of a grant revokes the whole grant. Unknown tokens succeed too, so the endpoint tells
 * a caller nothing about which tokens exist.
 */
export async function revokeToken(
  deps: TokenDeps,
  input: unknown,
): Promise<Result<undefined, { code: 'invalid_request'; description: string }>> {
  const parsed = revokeTokenSchema.safeParse(input)
  if (!parsed.success) return err({ code: 'invalid_request', description: 'Send token.' })
  const grant = await grantForToken(deps.store, parsed.data.token)
  const clientMatches = parsed.data.client_id === undefined || parsed.data.client_id === grant?.clientId
  if (grant?.revokedAt === null && clientMatches) {
    await deps.store.revokeGrant(grant.id, deps.now())
    await deps.onRevoked(grant, 'client')
  }
  return ok(undefined)
}

/** What an OAuth access token authorizes: its member and whether every request it sends is read-only. */
export interface AccessGrant {
  readonly grantId: Id
  readonly userId: Id
  readonly readOnly: boolean
}

/** Resolves an `ops_` access token issued by OAuth with one read; null when unknown, revoked or expired. */
export async function resolveAccessToken(
  deps: Pick<OAuthDeps, 'store' | 'now'>,
  token: string,
): Promise<AccessGrant | null> {
  const secret = accessSecretOf(token)
  if (secret === null) return null
  const grant = await deps.store.findGrantByAccessHash(await hashSecret(secret))
  if (grant?.revokedAt !== null || !token.startsWith(`ops_${grant.userId}.`)) return null
  if (grant.accessExpiresAt === null || deps.now() > grant.accessExpiresAt) return null
  return { grantId: grant.id, userId: grant.userId, readOnly: grant.scope === 'read_only' }
}

/** A connected app as the Profile page and `GET /api/v1/oauth/grants` show it; no hashes. */
export interface ConnectedApp {
  readonly id: Id
  readonly clientName: string
  readonly scope: OAuthScope
  readonly userId: Id
  readonly approvedBy: Id
  readonly createdAt: number
}

const connected = (grant: OAuthGrant): ConnectedApp => ({
  id: grant.id,
  clientName: grant.clientName,
  scope: grant.scope,
  userId: grant.userId,
  approvedBy: grant.approvedBy,
  createdAt: grant.createdAt,
})

/** Apps that hold a live grant acting as, or approved by, the person. */
export async function listConnectedApps(deps: OAuthDeps, person: OAuthPerson): Promise<Result<ConnectedApp[]>> {
  const grants = await deps.store.listGrantsFor(person.id)
  return ok(grants.filter((grant) => grant.revokedAt === null && grant.codeUsedAt !== null).map(connected))
}

/** Disconnects an app the person connected or that acts as them; its tokens stop working at once. */
export async function disconnectApp(deps: TokenDeps, person: OAuthPerson, input: unknown): Promise<Result<undefined>> {
  const parsed = oauthGrantIdSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('Choose a connected app.', parsed.error.issues))
  const grant = await deps.store.getGrant(parsed.data.id)
  const mine = grant !== undefined && (grant.userId === person.id || grant.approvedBy === person.id)
  if (!mine || grant.revokedAt !== null) return err(domainError('NOT_FOUND', 'Connected app not found.'))
  await deps.store.revokeGrant(grant.id, deps.now())
  await deps.onRevoked(grant, 'person')
  return ok(undefined)
}
