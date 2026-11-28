import { exchangeToken } from '@ops/module-identity'
import { oauthDeps } from '../../../server/oauth/deps'
import { oauthFailure, oauthJson, preflight, readForm } from '../../../server/oauth/http'

export const dynamic = 'force-dynamic'

/** OAuth 2.1 token endpoint: authorization_code with PKCE, or refresh_token with rotation. */
export async function POST(request: Request): Promise<Response> {
  const form = await readForm(request, true)
  if (form instanceof Response) return form
  const result = await exchangeToken(await oauthDeps(), form)
  return result.ok ? oauthJson(result.value, { cors: true }) : oauthFailure(result.error, true)
}

export const OPTIONS = preflight
