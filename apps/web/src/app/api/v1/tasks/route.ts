import { createTaskOnce } from '@ops/module-work'
import { contractBody } from '../../../../server/api/contracts'
import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'
import { listTaskRecords } from '../../../../server/api/work-lists'
import { workCommandDeps } from '@/server/container'

export const dynamic = 'force-dynamic'

/** `tasks.list` */
export const GET = apiRoute(async ({ request, context }) => listTaskRecords(context, new URL(request.url)))

type Handler = (request: Request, route: { params: Promise<Record<string, never>> }) => Promise<Response>

/** `tasks.create`: 201 for a new task, 200 with `duplicate: true` when `requestKey` already created one. */
export const POST: Handler = async (request, route) => {
  const state = { duplicate: false }
  const inner = apiRoute(async ({ request: req, context }) => {
    const body = await contractBody(req, 'tasks.create')
    if (!body.ok) return body
    const result = await createTaskOnce(await workCommandDeps(context), body.value)
    if (!result.ok) return result
    state.duplicate = result.value.duplicate
    return ok(state.duplicate ? { ...result.value.task, duplicate: true } : result.value.task)
  }, 201)
  const response = await inner(request, route)
  return state.duplicate ? new Response(response.body, { status: 200, headers: response.headers }) : response
}
