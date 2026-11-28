import { listConnectedApps } from '@ops/module-identity'
import { apiRoute } from '../../../../../server/api/http'
import { oauthDeps } from '../../../../../server/oauth/deps'

export const dynamic = 'force-dynamic'

/** `oauth.grants.list` */
export const GET = apiRoute(async ({ context }) => listConnectedApps(await oauthDeps(context.actor.id), context.actor))
