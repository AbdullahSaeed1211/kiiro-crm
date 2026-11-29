'use server'

import { listApprovalComments, postApprovalComment, type ApprovalComment, type ApprovalSubject } from '@ops/module-work'
import { actionFailure, toActionResult, type ActionResult } from '../../action-result'
import { approvalCommentDeps } from '../../work/approval-comment-deps'

const SUBJECTS: readonly ApprovalSubject[] = ['deliverable', 'content']
const asSubject = (value: string): ApprovalSubject => SUBJECTS.find((subject) => subject === value) ?? 'deliverable'

/** The thread of one deliverable or content item, for the staff screens. */
export async function listThread(
  subject: string,
  subjectId: string,
): Promise<ActionResult<readonly ApprovalComment[]>> {
  try {
    const deps = await approvalCommentDeps()
    return toActionResult(await listApprovalComments(deps, { subject: asSubject(subject), subjectId }))
  } catch (error) {
    return actionFailure(error, 'listThread', 'Could not load the comments.')
  }
}

/** A staff comment on a deliverable or content item. */
export async function postThreadComment(input: {
  readonly subject: string
  readonly subjectId: string
  readonly body: string
}): Promise<ActionResult<ApprovalComment>> {
  try {
    const deps = await approvalCommentDeps()
    return toActionResult(await postApprovalComment(deps, { ...input, subject: asSubject(input.subject) }))
  } catch (error) {
    return actionFailure(error, 'postThreadComment', 'Could not post the comment.')
  }
}
