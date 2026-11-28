import type { AuthorizationErrorReason } from '@ops/module-identity'

/** Authorization request parameters the consent form carries back; anything else is dropped. */
export const AUTHORIZE_PARAMS = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
] as const

type SearchParams = Readonly<Record<string, string | string[] | undefined>>

/** The known authorization parameters; a repeated one makes the request invalid (RFC 6749 §3.1), so it is dropped. */
export function authorizeQuery(params: SearchParams): Record<string, string> {
  const query: Record<string, string> = {}
  for (const key of AUTHORIZE_PARAMS) {
    const value = params[key]
    if (typeof value === 'string') query[key] = value
  }
  return query
}

const REASONS: readonly AuthorizationErrorReason[] = [
  'incomplete',
  'unknown_client',
  'unregistered_redirect',
  'not_allowed',
]

/** The error page a failed consent decision sent the browser to, if any. */
export function errorReasonOf(params: SearchParams): AuthorizationErrorReason | undefined {
  return REASONS.find((reason) => reason === params.error && params.client_id === undefined)
}
