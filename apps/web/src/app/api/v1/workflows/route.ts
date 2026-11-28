import { ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'
import { loadWorkflowCatalog } from '../../../../server/queries/settings/workflows'

export const dynamic = 'force-dynamic'

/** `workflows.list`: every role may read; stages carry category, order and required fields. */
export const GET = apiRoute(async ({ context }) => ok({ workflows: await loadWorkflowCatalog(context, false) }))
