import { authorizationServerMetadata } from '@ops/module-identity'
import { oauthIssuer } from '../../../server/oauth/deps'
import { oauthJson, preflight } from '../../../server/oauth/http'

export const dynamic = 'force-dynamic'

/** RFC 8414 discovery: this tenant is its own authorization server. */
export function GET(): Response {
  return oauthJson(authorizationServerMetadata(oauthIssuer()), { cors: true })
}

export const OPTIONS = preflight
