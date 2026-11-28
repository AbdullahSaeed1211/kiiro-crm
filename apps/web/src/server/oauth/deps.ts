import config from '@payload-config'
import { createOAuthStore } from '@ops/adapter-payload'
import type { Id } from '@ops/kernel'
import type { OAuthGrant, RevokeReason, TokenDeps } from '@ops/module-identity'
import type { Actor } from '@ops/platform'
import { createLocalReq, getPayload, type Payload } from 'payload'
import { normalizeLocale, type Locale } from '../../i18n/locale'
import { recordAuditEvent, type AuditEvent } from '../audit/record'

/** This tenant's origin: the OAuth issuer and the base of every endpoint in its metadata. */
export function oauthIssuer(): string {
  return (process.env.APP_ORIGIN || 'http://localhost:3000').replace(/\/$/u, '')
}

/** Appends an OAuth audit event; `actorId` null records a system action such as an anonymous registration. */
export async function recordOAuthEvent(payload: Payload, actorId: Id | null, event: AuditEvent): Promise<void> {
  const req = await createLocalReq({}, payload)
  // Only the actor's id is written; the audit row leaves it empty for system actions.
  await recordAuditEvent({ payload, req, actor: { id: actorId } as Actor }, event)
}

const revokedEvent = (grant: OAuthGrant, reason: RevokeReason): AuditEvent => ({
  verb: 'oauth.revoked',
  summary: grant.clientName,
  data: { grantId: grant.id, clientId: grant.clientId, userId: grant.userId, reason },
})

/** The workspace language, readable before sign-in because the consent screen can show errors first. */
export async function oauthLocale(payload: Payload): Promise<Locale> {
  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  return normalizeLocale(Reflect.get(settings, 'locale'))
}

/** OAuth dependencies on the tenant database; `actorId` is the signed-in person, when there is one. */
export async function oauthDeps(actorId: Id | null = null): Promise<TokenDeps & { payload: Payload }> {
  const payload = await getPayload({ config })
  return {
    payload,
    store: createOAuthStore(payload),
    now: Date.now,
    issuer: oauthIssuer(),
    onRevoked: (grant, reason) => recordOAuthEvent(payload, actorId ?? grant.userId, revokedEvent(grant, reason)),
  }
}
