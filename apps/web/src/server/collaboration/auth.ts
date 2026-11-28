import type { Payload, PayloadRequest, TypedUser } from 'payload'
import { readOnlyTokenRejection, userForApiToken } from '../auth/api-tokens'

export interface AuthContext {
  readonly user: TypedUser & Record<string, unknown>
  readonly id: string
  readonly role: 'owner' | 'manager' | 'staff'
}

function record(value: TypedUser): TypedUser & Record<string, unknown> {
  return value as TypedUser & Record<string, unknown>
}

/** The user from `Authorization: Bearer ops_...` or, without one, the Payload session cookie. */
async function userOf(payload: Payload, request: Request): Promise<TypedUser | null> {
  const bearer = /^Bearer (ops_\S+)$/u.exec(request.headers.get('authorization') ?? '')?.[1]
  if (bearer !== undefined) {
    const user = await userForApiToken(payload, bearer)
    // a read-only token cannot write through these routes
    if (user !== null && readOnlyTokenRejection(request, user) !== undefined) return null
    return user === null ? null : ({ ...user, collection: 'users' } as unknown as TypedUser)
  }
  return (await payload.auth({ headers: request.headers })).user
}

/** Authenticates a product route with a personal API token or the same Payload cookie as the admin API. */
export async function authenticate(payload: Payload, request: Request): Promise<AuthContext | null> {
  const authed = await userOf(payload, request)
  if (authed === null) return null
  const user = record(authed)
  if (user.active !== true) return null
  const roleValue = user.role
  const role = roleValue === 'owner' || roleValue === 'manager' ? roleValue : 'staff'
  return { user, id: user.id, role }
}

/** A Payload local request that carries the authenticated user, for reads and writes made on their behalf. */
export function requestForUser(payload: Payload, user: Record<string, unknown>): PayloadRequest {
  return { payload, user } as unknown as PayloadRequest
}
