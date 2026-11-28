import { createDeliverable } from '@ops/module-work'
import { asId, ok } from '@ops/kernel'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { workCommandDeps } from '@/server/container'

export const dynamic = 'force-dynamic'

/** `projects.deliverables.list` */
export const GET = apiRoute<{ id: string }>(async ({ params, context }) => {
  const deliverables = await (await workCommandDeps(context)).repo.listDeliverables(asId(params.id))
  return ok({ deliverables })
})

export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'projects.deliverables.create')
  return body.ok
    ? createDeliverable(await workCommandDeps(context), { ...body.value, projectId: asId(params.id) })
    : body
}, 201)
