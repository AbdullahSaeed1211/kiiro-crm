import { createApprovalCommentStore } from '@ops/adapter-payload'
import type { ApprovalCommentDeps } from '@ops/module-work'
import { getProductContext, type ProductContext } from '../auth/context'
import { workCommandDeps } from '../container'

/** Work deps plus the comment store; staff comments carry the signed-in person's name. */
export async function approvalCommentDeps(requestContext?: ProductContext): Promise<ApprovalCommentDeps> {
  const context = requestContext ?? (await getProductContext())
  const name = context.user.name
  return {
    ...(await workCommandDeps(context)),
    comments: createApprovalCommentStore(context.req),
    actorName: typeof name === 'string' && name !== '' ? name : 'Team',
  }
}
