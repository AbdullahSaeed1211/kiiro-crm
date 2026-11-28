import { domainError, err, ok } from '@ops/kernel'
import { apiRoute } from '../../../../server/api/http'
import { readQuery } from '../../../../server/collaboration/query'
import { listPendingApprovals } from '../../../../server/collaboration/approvals'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const approvalsQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) })

/** `approvals.list`: waiting agent sends, for owners and managers only. */
export const GET = apiRoute(({ request, context }) => {
  if (context.actor.role === 'staff' || context.user.kind === 'agent')
    return Promise.resolve(err(domainError('FORBIDDEN', 'Only an owner or manager can see what is waiting.')))
  const query = readQuery(request, approvalsQuery)
  return query.ok
    ? listPendingApprovals(context, query.value.limit).then((approvals) => ok({ approvals }))
    : Promise.resolve(query)
})
