import { getCloudflareContext } from '@opennextjs/cloudflare'
import type { OAuthError } from '@ops/module-identity'

const MAX_BODY = 16_384

// Registered clients are unknown in advance, so only discovery, registration and the token endpoint allow any origin.
const CORS: Readonly<Record<string, string>> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
  'Access-Control-Max-Age': '600',
}

const NO_STORE: Readonly<Record<string, string>> = { 'Cache-Control': 'no-store', Pragma: 'no-cache' }

/** Answers a CORS preflight for the public OAuth endpoints. */
export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS })
}

/** An OAuth JSON body that is never cached; `cors` adds the any-origin headers. */
export function oauthJson(body: unknown, options: { status?: number; cors?: boolean } = {}): Response {
  const headers = { ...NO_STORE, ...(options.cors === true ? CORS : {}) }
  return Response.json(body, { status: options.status ?? 200, headers })
}

/** RFC 6749 §5.2 error body: 401 for client authentication, 503 when busy, 400 otherwise. */
export function oauthFailure(error: OAuthError, cors = false): Response {
  const statuses: Partial<Record<OAuthError['code'], number>> = { invalid_client: 401, temporarily_unavailable: 503 }
  const body = { error: error.code, error_description: error.description }
  return oauthJson(body, { status: statuses[error.code] ?? 400, cors })
}

const invalidRequest = (description: string, cors: boolean) =>
  oauthFailure({ code: 'invalid_request', description }, cors)

async function boundedText(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null
  const text = await request.text()
  return text.length > MAX_BODY ? null : text
}

/** Reads an `application/x-www-form-urlencoded` body; a repeated parameter is rejected (RFC 6749 §3.1). */
export async function readForm(request: Request, cors = false): Promise<Record<string, string> | Response> {
  if (request.headers.get('content-type')?.toLowerCase().startsWith('application/x-www-form-urlencoded') !== true)
    return invalidRequest('Send the body as application/x-www-form-urlencoded.', cors)
  const text = await boundedText(request)
  if (text === null) return invalidRequest('The request body is too large.', cors)
  const params = new URLSearchParams(text)
  const form: Record<string, string> = {}
  for (const [key, value] of params) {
    if (key in form) return invalidRequest(`${key} is repeated.`, cors)
    form[key] = value
  }
  return form
}

/** Reads a bounded JSON object body. */
export async function readJsonObject(request: Request, cors = false): Promise<Record<string, unknown> | Response> {
  if (request.headers.get('content-type')?.toLowerCase().includes('application/json') !== true)
    return invalidRequest('Send the body as application/json.', cors)
  const text = await boundedText(request)
  if (text === null) return invalidRequest('The request body is too large.', cors)
  return jsonObjectOf(text) ?? invalidRequest('Send a JSON object.', cors)
}

function jsonObjectOf(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

/** Per-address limit on the shared auth rate-limit binding; fails closed when the binding is unavailable. */
export async function oauthRateLimit(request: Request, bucket: string): Promise<Response | undefined> {
  try {
    const { env } = await getCloudflareContext({ async: true })
    const address = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? 'unknown'
    const result = await env.RATE_LIMIT_AUTH.limit({ key: `oauth-${bucket}:${address.split(',')[0]?.trim() ?? ''}` })
    if (result.success) return undefined
    const response = oauthFailure(
      { code: 'temporarily_unavailable', description: 'Too many requests. Try again later.' },
      true,
    )
    response.headers.set('Retry-After', '60')
    return new Response(response.body, { status: 429, headers: response.headers })
  } catch {
    return oauthFailure({ code: 'temporarily_unavailable', description: 'Registration is unavailable.' }, true)
  }
}
