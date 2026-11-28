import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { sendForApproval } from '@/server/work/approval-send'

export const dynamic = 'force-dynamic'

/** `deliverables.sendForApproval` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'deliverables.sendForApproval')
  return body.ok ? sendForApproval({ context, request, deliverableId: params.id, body: body.value }) : body
})
