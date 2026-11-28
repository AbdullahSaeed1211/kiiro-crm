import { apiRoute } from '../../../../../server/api/http'
import { reportTime } from '../../../../../server/api/reports'

export const dynamic = 'force-dynamic'

/** `reports.time` */
export const GET = apiRoute(({ request, context }) => reportTime(context, request))
