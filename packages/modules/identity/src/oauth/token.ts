import { ok } from '@ops/kernel'
import type { OAuthDeps, OAuthGrant, OAuthGrantPatch, OAuthResult, OAuthScope } from './ports'
import {
  hashSecret,
  newSecret,
  OAUTH_LIMITS,
  oauthError,
  parseGrantToken,
  pkceMatches,
  scopeOf,
  TOKEN_FORMAT,
} from './rules'
import { codeExchangeSchema, refreshSchema } from './schema'

/** RFC 6749 §5.1 success body. */
export interface TokenResponse {
  readonly access_token: string
  readonly token_type: 'Bearer'
  readonly expires_in: number
  readonly refresh_token: string
  readonly scope: OAuthScope
}

/** Why a grant was revoked; reuse means a code or refresh token was presented twice. */
export type RevokeReason = 'code_reuse' | 'refresh_reuse' | 'client' | 'person'

/** Token-endpoint dependencies: the audit hook hears about reuse revocations. */
export interface TokenDeps extends OAuthDeps {
  readonly onRevoked: (grant: OAuthGrant, reason: RevokeReason) => Promise<void>
}

const invalidGrant = <T>(description = 'The code or refresh token is invalid, expired or already used.') =>
  oauthError<T>('invalid_grant', description)

async function revoke(deps: TokenDeps, grant: OAuthGrant, reason: RevokeReason): Promise<void> {
  await deps.store.revokeGrant(grant.id, deps.now())
  await deps.onRevoked(grant, reason)
}

/** Issues a fresh access and refresh token pair, compare-and-set against the grant version that was checked. */
async function issue(deps: TokenDeps, grant: OAuthGrant, extra: OAuthGrantPatch): Promise<OAuthResult<TokenResponse>> {
  const access = newSecret()
  const refresh = newSecret()
  const now = deps.now()
  const saved = await deps.store.updateGrant(grant.id, grant.version, {
    ...extra,
    accessHash: await hashSecret(access),
    accessExpiresAt: now + OAUTH_LIMITS.accessTtlMs,
    refreshHash: await hashSecret(refresh),
    refreshExpiresAt: now + OAUTH_LIMITS.refreshTtlMs,
  })
  // Losing the race means the same code or refresh token was redeemed twice at once.
  if (!saved) {
    await revoke(deps, grant, extra.codeUsedAt === undefined ? 'refresh_reuse' : 'code_reuse')
    return invalidGrant()
  }
  return ok({
    access_token: TOKEN_FORMAT.access(grant.userId, access),
    token_type: 'Bearer',
    expires_in: OAUTH_LIMITS.accessTtlMs / 1000,
    refresh_token: TOKEN_FORMAT.refresh(grant.id, refresh),
    scope: grant.scope,
  })
}

/** The grant a code or refresh token names, when its client matches and it is not revoked. */
async function liveGrant(deps: TokenDeps, presented: { kind: 'code' | 'refresh'; token: string; clientId: string }) {
  const parsed = parseGrantToken(presented.kind, presented.token)
  if (parsed === null) return null
  const grant = await deps.store.getGrant(parsed.id)
  if (grant?.revokedAt !== null || grant.clientId !== presented.clientId) return null
  return { grant, hash: await hashSecret(parsed.secret) }
}

type CodeForm = ReturnType<typeof codeExchangeSchema.parse>

async function codeProblem(deps: TokenDeps, grant: OAuthGrant, form: CodeForm): Promise<string | undefined> {
  if (deps.now() > grant.codeExpiresAt) return 'The authorization code has expired.'
  if (form.redirect_uri !== grant.redirectUri) return 'redirect_uri does not match the authorization request.'
  if (form.resource !== undefined && grant.resource !== null && form.resource !== grant.resource)
    return 'resource does not match the authorization request.'
  if (!(await pkceMatches(form.code_verifier, grant.codeChallenge))) return 'code_verifier does not match.'
  if (!(await deps.store.userIsActive(grant.userId))) return 'The member this app acts as is no longer active.'
  return undefined
}

async function redeemCode(deps: TokenDeps, input: unknown): Promise<OAuthResult<TokenResponse>> {
  const parsed = codeExchangeSchema.safeParse(input)
  if (!parsed.success) return oauthError('invalid_request', 'Send code, redirect_uri, client_id and code_verifier.')
  const found = await liveGrant(deps, { kind: 'code', token: parsed.data.code, clientId: parsed.data.client_id })
  if (found === null || found.hash !== found.grant.codeHash) return invalidGrant()
  const { grant } = found
  if (grant.codeUsedAt !== null) {
    await revoke(deps, grant, 'code_reuse')
    return invalidGrant()
  }
  const problem = await codeProblem(deps, grant, parsed.data)
  return problem === undefined ? issue(deps, grant, { codeUsedAt: deps.now() }) : invalidGrant(problem)
}

async function refreshProblem(
  deps: TokenDeps,
  grant: OAuthGrant,
  scope: string | undefined,
): Promise<OAuthResult<TokenResponse> | undefined> {
  if (grant.refreshExpiresAt === null || deps.now() > grant.refreshExpiresAt)
    return invalidGrant('The refresh token has expired.')
  const asked = scopeOf(scope)
  if (!asked.ok) return oauthError(asked.error.code, asked.error.description)
  if (scope !== undefined && asked.value === 'full_access' && grant.scope === 'read_only')
    return oauthError('invalid_scope', 'This app was granted read-only access.')
  if (!(await deps.store.userIsActive(grant.userId))) return invalidGrant('The member is no longer active.')
  return undefined
}

async function rotateRefresh(deps: TokenDeps, input: unknown): Promise<OAuthResult<TokenResponse>> {
  const parsed = refreshSchema.safeParse(input)
  if (!parsed.success) return oauthError('invalid_request', 'Send refresh_token and client_id.')
  const found = await liveGrant(deps, {
    kind: 'refresh',
    token: parsed.data.refresh_token,
    clientId: parsed.data.client_id,
  })
  if (found === null) return invalidGrant()
  const { grant, hash } = found
  if (grant.retiredRefreshHashes.includes(hash)) {
    await revoke(deps, grant, 'refresh_reuse')
    return invalidGrant()
  }
  if (grant.refreshHash !== hash) return invalidGrant()
  const problem = await refreshProblem(deps, grant, parsed.data.scope)
  if (problem !== undefined) return problem
  const retired = [hash, ...grant.retiredRefreshHashes].slice(0, OAUTH_LIMITS.retiredRefreshKept)
  return issue(deps, grant, { retiredRefreshHashes: retired })
}

/** `POST /oauth/token`: authorization_code with PKCE, or refresh_token with rotation and reuse detection. */
export async function exchangeToken(deps: TokenDeps, input: unknown): Promise<OAuthResult<TokenResponse>> {
  const grantType: unknown = typeof input === 'object' && input !== null ? Reflect.get(input, 'grant_type') : undefined
  if (grantType === 'authorization_code') return redeemCode(deps, input)
  if (grantType === 'refresh_token') return rotateRefresh(deps, input)
  return grantType === undefined
    ? oauthError('invalid_request', 'Send grant_type.')
    : oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token.')
}
