import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../../server/api/http'
import { matchQuery, readQuery } from '../../../../../server/collaboration/query'
import { matchRecordsByEmail } from '../../../../../server/collaboration/reads'

export const dynamic = 'force-dynamic'

/** `records.match` */
export const GET = apiRoute(async ({ request, context }) => {
  const query = readQuery(request, matchQuery)
  return query.ok ? ok({ records: await matchRecordsByEmail(context, query.value.email) }) : query
})
