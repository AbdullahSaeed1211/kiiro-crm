import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'
import { commentsQuery, notFound, readQuery } from '../../../../server/collaboration/query'
import { listRecordComments } from '../../../../server/collaboration/reads'

export const dynamic = 'force-dynamic'

export { POST } from '../../../../server/api/routes/comments/route'

/** `comments.list` */
export const GET = apiRoute(async ({ request, context }) => {
  const query = readQuery(request, commentsQuery)
  if (!query.ok) return query
  const comments = await listRecordComments(context, query.value, query.value.limit)
  return comments === null ? notFound() : ok({ comments })
})
