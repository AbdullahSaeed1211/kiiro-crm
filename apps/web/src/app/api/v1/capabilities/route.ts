import { loadCapabilities } from '../../../../server/api/capabilities'
import { apiRoute } from '../../../../server/api/http'

export const dynamic = 'force-dynamic'

/** `capabilities.get` */
export const GET = apiRoute(({ context }) => loadCapabilities(context))
