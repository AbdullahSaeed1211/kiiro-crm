import { revokeToken } from '@ops/module-identity'
import { oauthDeps } from '../../../server/oauth/deps'
import { oauthFailure, oauthJson, readForm } from '../../../server/oauth/http'

export const dynamic = 'force-dynamic'

/** RFC 7009 revocation: any token of a grant ends the whole grant; unknown tokens also answer 200. */
export async function POST(request: Request): Promise<Response> {
  const form = await readForm(request)
  if (form instanceof Response) return form
  const result = await revokeToken(await oauthDeps(), form)
  return result.ok ? oauthJson({}) : oauthFailure(result.error)
}
