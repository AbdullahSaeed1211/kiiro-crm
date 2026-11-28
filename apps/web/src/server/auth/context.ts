import config from '@payload-config'
import { resolveActor } from '@ops/adapter-payload'
import { type Actor, type Role } from '@ops/platform'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { cache } from 'react'
import { userForApiToken, type ApiTokenFlags } from './api-tokens'

type AuthedUser = NonNullable<PayloadRequest['user']>

export interface ProductContext {
  readonly payload: Payload
  readonly req: PayloadRequest
  readonly actor: Actor
  readonly user: Record<string, unknown>
  // set when the request authenticated with an API token rather than a session
  readonly token?: ApiTokenFlags
}

/** The signed-in user: a session cookie, or a personal API token sent as `Authorization: Bearer ops_...`. */
async function authenticate(
  payload: Payload,
  requestHeaders: Headers,
): Promise<{ user: AuthedUser; token?: ApiTokenFlags } | null> {
  const bearer = /^Bearer (ops_\S+)$/u.exec(requestHeaders.get('authorization') ?? '')?.[1]
  if (bearer !== undefined) {
    const found = await userForApiToken(payload, bearer)
    if (found === null) return null
    const { apiToken, ...user } = found
    // server actions are POSTs that never pass through apiRoute; read-only tokens may not call them
    if (apiToken.readOnly && requestHeaders.has('next-action')) return null
    return { user: { ...user, collection: 'users' }, token: apiToken }
  }
  const auth = await payload.auth({ headers: requestHeaders })
  return auth.user === null ? null : { user: auth.user }
}

// Bearer tokens skip the user, grant and actor reads for a few seconds; revocation and deactivation apply within the TTL.
const BEARER_TTL_MS = 15_000
const BEARER_MAX = 500
interface CachedBearer {
  readonly at: number
  readonly user: AuthedUser
  readonly token: ApiTokenFlags
  readonly actor: Actor
}
const bearerCache = new Map<string, CachedBearer>()

const bearerOf = (requestHeaders: Headers) => /^Bearer (ops_\S+)$/u.exec(requestHeaders.get('authorization') ?? '')?.[1]

// server actions never take the shortcut: they re-check the token's read-only flag
function cachedBearer(bearer: string | undefined, requestHeaders: Headers): CachedBearer | undefined {
  const hit = bearer === undefined ? undefined : bearerCache.get(bearer)
  return hit !== undefined && Date.now() - hit.at < BEARER_TTL_MS && !requestHeaders.has('next-action')
    ? hit
    : undefined
}

function rememberBearer(bearer: string | undefined, entry: Omit<CachedBearer, 'at'> | undefined): void {
  if (bearer === undefined || entry === undefined) return
  if (bearerCache.size >= BEARER_MAX) bearerCache.clear()
  bearerCache.set(bearer, { ...entry, at: Date.now() })
}

async function contextFor(payload: Payload, requestHeaders: Headers): Promise<ProductContext | null> {
  const bearer = bearerOf(requestHeaders)
  const hit = cachedBearer(bearer, requestHeaders)
  if (hit !== undefined) {
    const req = await createLocalReq({ user: hit.user }, payload)
    return { payload, req, actor: hit.actor, user: hit.user as unknown as Record<string, unknown>, token: hit.token }
  }
  const auth = await authenticate(payload, requestHeaders)
  if (auth === null) return null
  const req = await createLocalReq({ user: auth.user }, payload)
  const actor = await resolveActor(req)
  if (actor?.active !== true) return null
  rememberBearer(bearer, auth.token === undefined ? undefined : { user: auth.user, token: auth.token, actor })
  return {
    payload,
    req,
    actor,
    user: auth.user as unknown as Record<string, unknown>,
    ...(auth.token === undefined ? {} : { token: auth.token }),
  }
}

/** Request-scoped authentication and tenant context, or `null` without an active session. API routes use this. */
export const findProductContext = cache(async (): Promise<ProductContext | null> =>
  contextFor(await getPayload({ config }), await headers()),
)

/** Request-scoped authentication and tenant context; pages without an active session redirect to login. */
export const getProductContext = cache(async (): Promise<ProductContext> => {
  const context = await findProductContext()
  if (context === null) redirect('/login')
  return context
})

/** Request-scoped workspace settings shared by layouts and page queries. */
export const getWorkspaceSettings = cache(async (): Promise<Record<string, unknown>> => {
  const context = await getProductContext()
  return (await context.payload.findGlobal({
    slug: 'settings',
    depth: 0,
    overrideAccess: false,
    req: context.req,
  })) as unknown as Record<string, unknown>
})

export async function requireRole(...roles: readonly Role[]): Promise<ProductContext> {
  const context = await getProductContext()
  if (!roles.includes(context.actor.role)) notFound()
  return context
}
