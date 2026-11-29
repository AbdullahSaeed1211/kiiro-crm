import type { ApprovalComment } from '@ops/module-work'
import type { PortalApprovalCopy } from '../../../../i18n/client-approval-copy'
import { CommentForm } from './comment-form'
import { formatDate } from './portal-sections'

/** The comments on one item, oldest first, as plain text with line breaks, and a box to add one. */
export function CommentThread({
  comments,
  target,
  where,
}: Readonly<{
  comments: readonly ApprovalComment[]
  target: { readonly token: string; readonly kind: 'deliverable' | 'content'; readonly itemId: string }
  where: { readonly copy: PortalApprovalCopy; readonly locale: string }
}>) {
  const { copy, locale } = where
  return (
    <div className="grid gap-2 border-t pt-3">
      <h3 className="text-sm font-medium">{copy.commentsTitle}</h3>
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.commentNone}</p>
      ) : (
        <ul className="grid gap-2">
          {comments.map((comment) => (
            <li key={comment.id} className="grid gap-0.5 rounded-md bg-muted/40 p-3 text-sm">
              <span className="text-xs text-muted-foreground">
                {comment.side === 'client' ? copy.commentFromYou : comment.authorName} ·{' '}
                {formatDate(locale, comment.createdAt)}
              </span>
              <p className="whitespace-pre-line break-words">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}
      <CommentForm {...target} />
    </div>
  )
}
