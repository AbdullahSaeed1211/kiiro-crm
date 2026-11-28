import { ok } from '@ops/kernel'
import type { OAuthClient, OAuthDeps, OAuthResult } from './ports'
import { isSafeClientUrl, OAUTH_LIMITS, oauthError } from './rules'
import { registerClientSchema } from './schema'

const GRANT_TYPES = ['authorization_code', 'refresh_token']

/** The RFC 7591 response body of a registration. */
export interface RegisteredClient {
  readonly client_id: string
  readonly client_id_issued_at: number
  readonly client_name: string
  readonly redirect_uris: readonly string[]
  readonly grant_types: readonly string[]
  readonly response_types: readonly string[]
  readonly token_endpoint_auth_method: 'none'
}

function metadataProblem(input: {
  token_endpoint_auth_method?: string | undefined
  grant_types?: string[] | undefined
  response_types?: string[] | undefined
}): string | undefined {
  const method = input.token_endpoint_auth_method
  if (method !== undefined && method !== 'none')
    return 'Only public clients (token_endpoint_auth_method none) are supported.'
  if (input.grant_types?.some((type) => !GRANT_TYPES.includes(type)) === true)
    return 'grant_types may only hold authorization_code and refresh_token.'
  if (input.response_types?.some((type) => type !== 'code') === true) return 'response_types may only hold code.'
  return undefined
}

async function hasRoom(deps: OAuthDeps): Promise<boolean> {
  if ((await deps.store.countClients()) < OAUTH_LIMITS.maxClients) return true
  await deps.store.pruneUnusedClients(deps.now() - OAUTH_LIMITS.unusedClientMs)
  return (await deps.store.countClients()) < OAUTH_LIMITS.maxClients
}

/** RFC 7591 dynamic registration of a public client; redirect URIs must be https or http loopback. */
export async function registerClient(deps: OAuthDeps, input: unknown): Promise<OAuthResult<RegisteredClient>> {
  const parsed = registerClientSchema.safeParse(input)
  if (!parsed.success) return oauthError('invalid_client_metadata', 'Send redirect_uris and an optional client_name.')
  const metadata = parsed.data
  if (!metadata.redirect_uris.every(isSafeClientUrl))
    return oauthError('invalid_redirect_uri', 'Each redirect URI must be https, or http on localhost or 127.0.0.1.')
  const problem = metadataProblem(metadata)
  if (problem !== undefined) return oauthError('invalid_client_metadata', problem)
  if (!(await hasRoom(deps))) return oauthError('temporarily_unavailable', 'Too many registered clients.')
  const client: OAuthClient = {
    clientId: crypto.randomUUID(),
    clientName: metadata.client_name === undefined || metadata.client_name === '' ? 'MCP client' : metadata.client_name,
    redirectUris: [...new Set(metadata.redirect_uris)],
    createdAt: deps.now(),
  }
  await deps.store.createClient(client)
  return ok({
    client_id: client.clientId,
    client_id_issued_at: Math.floor(client.createdAt / 1000),
    client_name: client.clientName,
    redirect_uris: client.redirectUris,
    grant_types: GRANT_TYPES,
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  })
}
