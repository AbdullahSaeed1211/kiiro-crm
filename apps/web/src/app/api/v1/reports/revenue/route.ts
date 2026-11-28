import { apiRoute } from '../../../../../server/api/http'
import { reportRevenue } from '../../../../../server/api/reports'

export const dynamic = 'force-dynamic'

/** `reports.revenue` */
export const GET = apiRoute(({ request, context }) => reportRevenue(context, request))
