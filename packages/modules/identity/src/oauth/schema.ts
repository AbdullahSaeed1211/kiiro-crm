import { z } from 'zod'

const text = (max: number) => z.string().trim().min(1).max(max)
const optionalText = (max: number) => z.string().trim().max(max).optional()

/** RFC 7591 registration metadata this server reads; other metadata is ignored. */
export const registerClientSchema = z.object({
  redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
  client_name: optionalText(80),
  token_endpoint_auth_method: optionalText(40),
  grant_types: z.array(z.string().max(40)).max(5).optional(),
  response_types: z.array(z.string().max(40)).max(5).optional(),
})

/** Query of `GET /oauth/authorize`, also posted back by the consent form. */
export const authorizeRequestSchema = z.object({
  response_type: optionalText(40),
  client_id: text(80),
  redirect_uri: z.string().max(2000).optional(),
  code_challenge: optionalText(200),
  code_challenge_method: optionalText(20),
  state: z.string().max(1000).optional(),
  scope: optionalText(200),
  resource: z.string().max(2000).optional(),
})

const verifier = z
  .string()
  .regex(/^[A-Za-z0-9._~-]{43,128}$/u, 'code_verifier must be 43 to 128 unreserved characters.')

/** `grant_type=authorization_code` form of `POST /oauth/token`. */
export const codeExchangeSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: text(200),
  redirect_uri: text(2000),
  client_id: text(80),
  code_verifier: verifier,
  resource: z.string().max(2000).optional(),
})

/** `grant_type=refresh_token` form of `POST /oauth/token`. */
export const refreshSchema = z.object({
  grant_type: z.literal('refresh_token'),
  refresh_token: text(200),
  client_id: text(80),
  scope: optionalText(200),
  resource: z.string().max(2000).optional(),
})

/** Form of `POST /oauth/revoke` (RFC 7009). */
export const revokeTokenSchema = z.object({
  token: text(200),
  token_type_hint: optionalText(40),
  client_id: optionalText(80),
})

/** Input of the connected-app revoke on the product API. */
export const oauthGrantIdSchema = z.object({ id: text(64) })
