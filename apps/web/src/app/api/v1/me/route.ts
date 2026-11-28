import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'

export const dynamic = 'force-dynamic'

/** `me.get` */
export const GET = apiRoute(({ context }) =>
  Promise.resolve(
    ok({
      id: context.actor.id,
      name: typeof context.user.name === 'string' ? context.user.name : '',
      role: context.actor.role,
      kind: context.user.kind === 'agent' ? 'agent' : 'human',
      readOnly: context.token?.readOnly === true,
    }),
  ),
)
