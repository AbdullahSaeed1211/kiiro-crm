import { approvalCommentBodySchema } from '@ops/module-work'

/** The comment thread on a deliverable or content item; the client reads and writes the same thread in the portal. */
export const APPROVAL_COMMENT_CONTRACTS = {
  'deliverables.comments.list': {
    method: 'GET',
    path: '/api/v1/deliverables/:id/comments',
    summary:
      'The comments on a deliverable, oldest first: {comments:[{id, side: "client"|"staff", authorName, body, createdAt}]}. The client sees the same thread in the portal.',
    success: 200,
  },
  'deliverables.comments.create': {
    method: 'POST',
    path: '/api/v1/deliverables/:id/comments',
    summary:
      'Comment on a deliverable as staff (plain text, 1 to 2,000 characters). The client sees it in the portal; no email is sent. Returns the comment.',
    body: approvalCommentBodySchema,
    success: 201,
  },
  'content.comments.list': {
    method: 'GET',
    path: '/api/v1/content/:id/comments',
    summary: 'The comments on a content item, oldest first, in the same shape as a deliverable’s.',
    success: 200,
  },
  'content.comments.create': {
    method: 'POST',
    path: '/api/v1/content/:id/comments',
    summary: 'Comment on a content item as staff (plain text, 1 to 2,000 characters). Returns the comment.',
    body: approvalCommentBodySchema,
    success: 201,
  },
} as const
