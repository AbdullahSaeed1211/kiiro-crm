import { heartbeatTask } from '@ops/module-work'
import { optionalJson } from '../../../../../../server/api/contracts-queue'
import { apiRoute } from '../../../../../../server/api/http'
import { workCommandDeps } from '@/server/container'

export const dynamic = 'force-dynamic'

/** `tasks.heartbeat` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await optionalJson(request)
  return body.ok ? heartbeatTask(await workCommandDeps(context), { ...body.value, taskId: params.id }) : body
})
