'use server'

import { decideAuthorization } from '@ops/module-identity'
import { redirect } from 'next/navigation'
import { oauthDeps, recordOAuthEvent } from './deps'
import { AUTHORIZE_PARAMS } from './query'
import { consentContext } from './session'

// Only this action is exported: every export of a 'use server' file becomes callable from the client.
/** Applies the consent screen's Allow or Deny; Next.js checks the Origin header of every server action. */
export async function decideOAuthConsent(form: FormData): Promise<void> {
  const context = await consentContext()
  if (context === null) redirect('/login')
  const query: Record<string, string> = {}
  for (const key of AUTHORIZE_PARAMS) {
    const value = form.get(key)
    if (typeof value === 'string') query[key] = value
  }
  const actAs = form.get('actAs')
  const deps = await oauthDeps(context.actor.id)
  const step = await decideAuthorization(deps, context.actor, {
    query,
    approve: form.get('decision') === 'approve',
    actAs: typeof actAs === 'string' ? actAs : undefined,
  })
  if (step.kind === 'consent') return
  if (step.kind === 'error') redirect(`/oauth/authorize?error=${step.reason}`)
  if (step.granted !== undefined) {
    const { grantId, clientName, scope, userId } = step.granted
    await recordOAuthEvent(deps.payload, context.actor.id, {
      verb: 'oauth.granted',
      summary: clientName,
      data: { grantId, clientId: query.client_id, scope, userId },
    })
  }
  redirect(step.location)
}
