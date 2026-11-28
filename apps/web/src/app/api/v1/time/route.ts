import { ok } from '@ops/kernel'
import { apiRoute, readBody } from '../../../../server/api/http'
import { notFound } from '../../../../server/collaboration/query'
import { addTaskTime } from '../../../../server/time/entries'
import { addTimeSchema } from '../../../../server/time/schema'

export const dynamic = 'force-dynamic'

/** `time.add` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await readBody(request, addTimeSchema)
  if (!body.ok) return body
  const day = body.value.day ?? new Date().toISOString().slice(0, 10)
  const saved = await addTaskTime(context, {
    taskId: body.value.taskId,
    minutes: body.value.minutes,
    day: Date.parse(`${day}T00:00:00.000Z`),
    note: body.value.note ?? '',
  })
  return saved === null ? notFound() : ok({ id: saved.id, minutes: body.value.minutes, day })
}, 201)
