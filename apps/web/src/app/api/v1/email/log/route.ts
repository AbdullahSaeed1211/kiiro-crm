import { createMailStore, createRecordAccess } from '@ops/adapter-payload'
import { logEmailSchema, logExternalEmail } from '@ops/module-mail'
import { apiRoute, readBody } from '../../../../../server/api/http'

export const dynamic = 'force-dynamic'

type Handler = (request: Request, route: { params: Promise<Record<string, never>> }) => Promise<Response>

/** `email.log`: 201 for a new message, 200 with `duplicate: true` for a repeat. */
export const POST: Handler = async (request, route) => {
  const state = { duplicate: false }
  const inner = apiRoute(async ({ request: req, context }) => {
    const body = await readBody(req, logEmailSchema)
    if (!body.ok) return body
    const result = await logExternalEmail(
      {
        store: createMailStore(context.payload, () => Promise.resolve('')),
        recordAccess: createRecordAccess(context.req),
        actorId: String(context.actor.id),
        now: Date.now(),
      },
      body.value,
    )
    state.duplicate = result.ok && result.value.duplicate
    return result
  }, 201)
  const response = await inner(request, route)
  return state.duplicate ? new Response(response.body, { status: 200, headers: response.headers }) : response
}
