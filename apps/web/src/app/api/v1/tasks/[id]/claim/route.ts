import { ok } from '@ops/kernel'
import { claimTask } from '@ops/module-work'
import { optionalJson } from '../../../../../../server/api/contracts-queue'
import { apiRoute } from '../../../../../../server/api/http'
import { claimContext } from '../../../../../../server/work/claim-context'
import { workCommandDeps } from '@/server/container'

export const dynamic = 'force-dynamic'

/** `tasks.claim` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await optionalJson(request)
  if (!body.ok) return body
  const claimed = await claimTask(await workCommandDeps(context), { ...body.value, taskId: params.id })
  return claimed.ok ? ok({ ...claimed.value, ...(await claimContext(context, claimed.value)) }) : claimed
})
