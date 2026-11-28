import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'
import { emailQuery, notFound, readQuery } from '../../../../server/collaboration/query'
import { listRecordEmail } from '../../../../server/collaboration/reads'

export const dynamic = 'force-dynamic'

/** `email.list` */
export const GET = apiRoute(async ({ request, context }) => {
  const query = readQuery(request, emailQuery)
  if (!query.ok) return query
  const messages = await listRecordEmail(context, query.value, query.value.limit)
  return messages === null ? notFound() : ok({ messages })
})
