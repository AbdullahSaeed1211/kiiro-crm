import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { sendContentApproval } from '@/server/work/content-approval-send'

export const dynamic = 'force-dynamic'

/** `projects.contentApprovals.send` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'projects.contentApprovals.send')
  return body.ok ? sendContentApproval({ context, request, projectId: params.id, body: body.value }) : body
})
