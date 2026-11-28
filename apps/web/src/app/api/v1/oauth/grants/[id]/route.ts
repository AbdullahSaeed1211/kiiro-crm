import { disconnectApp } from '@ops/module-identity'
import { apiRoute } from '../../../../../../server/api/http'
import { oauthDeps } from '../../../../../../server/oauth/deps'

export const dynamic = 'force-dynamic'

/** `oauth.grants.revoke` */
export const DELETE = apiRoute<{ id: string }>(async ({ params, context }) =>
  disconnectApp(await oauthDeps(context.actor.id), context.actor, { id: params.id }),
)
