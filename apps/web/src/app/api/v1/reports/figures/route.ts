import { apiRoute } from '../../../../../server/api/http'
import { reportFigures } from '../../../../../server/api/reports'

export const dynamic = 'force-dynamic'

/** `reports.figures` */
export const GET = apiRoute(({ request, context }) => reportFigures(context, request))
