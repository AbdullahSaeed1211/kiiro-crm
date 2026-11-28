import { apiRoute } from '../../../../../server/api/http'
import { deleteView } from '../../../../../server/saved-views/saved-views'

export const dynamic = 'force-dynamic'

/** `views.delete` */
export const DELETE = apiRoute<{ id: string }>(({ params, context }) => deleteView(context, params.id))
