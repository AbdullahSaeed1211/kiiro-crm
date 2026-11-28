import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../../../../server/api/http'
import { activityQuery, notFound, readQuery, recordTypeSchema } from '../../../../../../../server/collaboration/query'
import { listRecordActivity } from '../../../../../../../server/collaboration/reads'

export const dynamic = 'force-dynamic'

/** `records.activity` */
export const GET = apiRoute<{ type: string; id: string }>(async ({ request, params, context }) => {
  const query = readQuery(request, activityQuery)
  if (!query.ok) return query
  const path = recordTypeSchema.safeParse(params.type)
  if (!path.success) return notFound()
  const events = await listRecordActivity(context, { recordType: path.data, recordId: params.id }, query.value.limit)
  return events === null ? notFound() : ok({ events })
})
