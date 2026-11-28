import type { Id } from '@ops/kernel'
import type { OAuthClient, OAuthDeps, OAuthErrorCode, OAuthPerson, OAuthScope } from './ports'
import { hashSecret, isSafeClientUrl, matchRedirectUri, newSecret, OAUTH_LIMITS, scopeOf, TOKEN_FORMAT } from './rules'
import { authorizeRequestSchema } from './schema'

/** A validated authorization request, ready for the consent screen. */
export interface AuthorizationRequest {
  readonly client: OAuthClient
  readonly redirectUri: string
  readonly scope: OAuthScope
  readonly state: string | undefined
  readonly codeChallenge: string
  readonly resource: string | null
}

/**
 * What to do with an authorization request: show an error page (unknown client or redirect URI, so never redirect),
 * send the browser back to the client, or ask for consent.
 */
export type AuthorizationStep =
  | { readonly kind: 'error'; readonly reason: AuthorizationErrorReason }
  | { readonly kind: 'redirect'; readonly location: string; readonly granted?: GrantSummary }
  | { readonly kind: 'consent'; readonly request: AuthorizationRequest }

/** Why an authorization request cannot even be sent back to the client. */
export type AuthorizationErrorReason = 'incomplete' | 'unknown_client' | 'unregistered_redirect' | 'not_allowed'

/** What an approval granted, for the audit log. */
interface GrantSummary {
  readonly grantId: Id
  readonly clientName: string
  readonly scope: OAuthScope
  readonly userId: Id
}

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/u

/** The client's redirect URI with `params` added; `iss` follows RFC 9207. */
function redirectTo(deps: OAuthDeps, uri: string, params: Record<string, string | undefined>): string {
  const url = new URL(uri)
  for (const [key, value] of Object.entries(params)) if (value !== undefined) url.searchParams.set(key, value)
  url.searchParams.set('iss', deps.issuer)
  return url.toString()
}

const errorRedirect =
  (deps: OAuthDeps, request: { redirectUri: string; state?: string | undefined }) =>
  (code: OAuthErrorCode, description: string): AuthorizationStep => ({
    kind: 'redirect',
    location: redirectTo(deps, request.redirectUri, {
      error: code,
      error_description: description,
      state: request.state,
    }),
  })

type Query = ReturnType<typeof authorizeRequestSchema.parse>

function protocolProblem(query: Query): [OAuthErrorCode, string] | undefined {
  if (query.response_type !== 'code') return ['unsupported_response_type', 'Use response_type=code.']
  if (query.code_challenge_method !== 'S256' || !CHALLENGE.test(query.code_challenge ?? ''))
    return ['invalid_request', 'PKCE is required: send code_challenge with code_challenge_method=S256.']
  if (query.resource !== undefined && !isSafeClientUrl(query.resource))
    return ['invalid_target', 'resource must be an absolute https URL.']
  return undefined
}

/** Validates an authorization request in the order RFC 6749 §4.1.2.1 requires. */
export async function checkAuthorization(deps: OAuthDeps, input: unknown): Promise<AuthorizationStep> {
  const parsed = authorizeRequestSchema.safeParse(input)
  if (!parsed.success) return { kind: 'error', reason: 'incomplete' }
  const query = parsed.data
  const client = await deps.store.findClient(query.client_id)
  if (client === undefined) return { kind: 'error', reason: 'unknown_client' }
  const redirectUri = matchRedirectUri(client.redirectUris, query.redirect_uri)
  if (redirectUri === null) return { kind: 'error', reason: 'unregistered_redirect' }
  const fail = errorRedirect(deps, { redirectUri, state: query.state })
  const problem = protocolProblem(query)
  if (problem !== undefined) return fail(...problem)
  const scope = scopeOf(query.scope)
  if (!scope.ok) return fail(scope.error.code, scope.error.description)
  const request = { client, redirectUri, scope: scope.value, state: query.state, resource: query.resource ?? null }
  return { kind: 'consent', request: { ...request, codeChallenge: query.code_challenge ?? '' } }
}

async function actingUser(deps: OAuthDeps, person: OAuthPerson, actAs: string | undefined): Promise<Id | null> {
  if (actAs === undefined || actAs === '' || actAs === person.id) return person.id
  if (person.role !== 'owner') return null
  return (await deps.store.agentMembers()).find((member) => member.id === actAs)?.id ?? null
}

/** The consent decision: a denial or an approval that issues a single-use code for the chosen member. */
export interface ConsentDecision {
  readonly query: unknown
  readonly approve: boolean
  readonly actAs?: string | undefined
}

async function issueCode(deps: OAuthDeps, request: AuthorizationRequest, people: { userId: Id; approvedBy: Id }) {
  const secret = newSecret()
  const grantId = await deps.store.createGrant({
    clientId: request.client.clientId,
    clientName: request.client.clientName,
    ...people,
    scope: request.scope,
    resource: request.resource,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
    codeHash: await hashSecret(secret),
    codeExpiresAt: deps.now() + OAUTH_LIMITS.codeTtlMs,
  })
  return { grantId, code: TOKEN_FORMAT.code(grantId, secret) }
}

/** Applies the signed-in person's consent decision to a re-validated request. */
export async function decideAuthorization(
  deps: OAuthDeps,
  person: OAuthPerson,
  decision: ConsentDecision,
): Promise<AuthorizationStep> {
  const step = await checkAuthorization(deps, decision.query)
  if (step.kind !== 'consent') return step
  const { request } = step
  if (!decision.approve) return errorRedirect(deps, request)('access_denied', 'The person declined access.')
  const userId = await actingUser(deps, person, decision.actAs)
  if (userId === null) return { kind: 'error', reason: 'not_allowed' }
  const { grantId, code } = await issueCode(deps, request, { userId, approvedBy: person.id })
  return {
    kind: 'redirect',
    location: redirectTo(deps, request.redirectUri, { code, state: request.state }),
    granted: { grantId, clientName: request.client.clientName, scope: request.scope, userId },
  }
}
