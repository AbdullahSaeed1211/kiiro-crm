import { z } from 'zod'

const commentBody = z.string().trim().min(1, 'Write a comment.').max(2_000, 'Use 2,000 characters or fewer.')

/** A staff comment on a deliverable or content item; the subject comes from the path. */
export const approvalCommentBodySchema = z.strictObject({ body: commentBody })

/** A client's comment from the portal on one deliverable or content item. */
export const clientCommentSchema = z.strictObject({
  subject: z.enum(['deliverable', 'content']),
  subjectId: z.string().min(1),
  body: commentBody,
})
