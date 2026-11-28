import { apiRoute } from '../../../../../server/api/http'
import { reportPipeline } from '../../../../../server/api/reports'

export const dynamic = 'force-dynamic'

/** `reports.pipeline` */
export const GET = apiRoute(({ context }) => reportPipeline(context))
