import { OAUTH_SCOPES } from './rules'

export type {
  OAuthClient,
  OAuthDeps,
  OAuthError,
  OAuthGrant,
  OAuthGrantDraft,
  OAuthGrantPatch,
  OAuthMember,
  OAuthPerson,
  OAuthScope,
  OAuthStore,
} from './ports'
export {
  checkAuthorization,
  decideAuthorization,
  type AuthorizationErrorReason,
  type AuthorizationRequest,
} from './authorize'
export { registerClient } from './register'
export { exchangeToken, type RevokeReason, type TokenDeps } from './token'
export { disconnectApp, listConnectedApps, resolveAccessToken, revokeToken } from './grants'
export { oauthGrantIdSchema } from './schema'

/** RFC 8414 metadata of one tenant's authorization server. */
export function authorizationServerMetadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: OAUTH_SCOPES,
    authorization_response_iss_parameter_supported: true,
  }
}
