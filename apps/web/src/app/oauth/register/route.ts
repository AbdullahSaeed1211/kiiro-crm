import { registerClient } from '@ops/module-identity'
import { oauthDeps, recordOAuthEvent } from '../../../server/oauth/deps'
import { oauthFailure, oauthJson, oauthRateLimit, preflight, readJsonObject } from '../../../server/oauth/http'

export const dynamic = 'force-dynamic'

/** RFC 7591 dynamic client registration for public MCP clients. */
export async function POST(request: Request): Promise<Response> {
  const limited = await oauthRateLimit(request, 'register')
  if (limited !== undefined) return limited
  const body = await readJsonObject(request, true)
  if (body instanceof Response) return body
  const deps = await oauthDeps()
  const result = await registerClient(deps, body)
  if (!result.ok) return oauthFailure(result.error, true)
  const { client_id: clientId, client_name: clientName, redirect_uris: redirectUris } = result.value
  await recordOAuthEvent(deps.payload, null, {
    verb: 'oauth.client_registered',
    summary: clientName,
    data: { clientId, redirectUris },
  })
  return oauthJson(result.value, { status: 201, cors: true })
}

export const OPTIONS = preflight
