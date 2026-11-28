import { apiRoute } from '../../../../../server/api/http'
import { reportRetainers } from '../../../../../server/api/reports'

export const dynamic = 'force-dynamic'

/** `reports.retainers` */
export const GET = apiRoute(({ request, context }) => reportRetainers(context, request))
