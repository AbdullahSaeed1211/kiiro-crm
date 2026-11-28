import { ok } from '@ops/kernel'
import { contractBody } from '../../../../server/api/contracts'
import { apiRoute } from '../../../../server/api/http'
import { readQuery } from '../../../../server/collaboration/query'
import { listSavedViews } from '../../../../server/queries/settings/listSavedViews'
import { saveView, viewListQuery } from '../../../../server/saved-views/saved-views'

export const dynamic = 'force-dynamic'

/** `views.list` */
export const GET = apiRoute(async ({ request, context }) => {
  const query = readQuery(request, viewListQuery)
  return query.ok ? ok({ views: await listSavedViews(query.value.recordType, context) }) : query
})

/** `views.save` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'views.save')
  return body.ok ? saveView(context, body.value) : body
}, 201)
