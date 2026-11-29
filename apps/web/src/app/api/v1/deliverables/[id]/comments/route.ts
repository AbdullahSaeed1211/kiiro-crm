import { listApprovalComments, postApprovalComment } from '@ops/module-work'
import { ok } from '@ops/kernel'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { approvalCommentDeps } from '@/server/work/approval-comment-deps'

export const dynamic = 'force-dynamic'

/** `deliverables.comments.list` */
export const GET = apiRoute<{ id: string }>(async ({ params, context }) => {
  const result = await listApprovalComments(await approvalCommentDeps(context), {
    subject: 'deliverable',
    subjectId: params.id,
  })
  return result.ok ? ok({ comments: result.value }) : result
})

/** `deliverables.comments.create` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'deliverables.comments.create')
  return body.ok
    ? postApprovalComment(await approvalCommentDeps(context), {
        subject: 'deliverable',
        subjectId: params.id,
        body: body.value.body,
      })
    : body
}, 201)
