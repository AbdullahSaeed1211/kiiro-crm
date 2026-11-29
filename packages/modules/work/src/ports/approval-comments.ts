import type { Id } from '@ops/kernel'

export type ApprovalSubject = 'deliverable' | 'content'

/** One comment in the thread of a deliverable or content item; times are epoch ms. */
export interface ApprovalComment {
  readonly id: Id
  readonly subject: ApprovalSubject
  readonly subjectId: Id
  readonly projectId: Id
  readonly side: 'client' | 'staff'
  readonly authorName: string
  readonly body: string
  readonly createdAt: number
}

export interface NewApprovalComment {
  readonly subject: ApprovalSubject
  readonly subjectId: Id
  readonly projectId: Id
  readonly side: 'client' | 'staff'
  readonly authorUserId: Id | null
  readonly authorContactId: Id | null
  readonly authorName: string
  readonly body: string
  readonly createdAt: number
}

/** Reads and writes comment threads; a write and its project activity entry land in one unit. */
export interface ApprovalCommentStore {
  /** The comments of the given items, oldest first. */
  list(subject: ApprovalSubject, subjectIds: readonly Id[]): Promise<readonly ApprovalComment[]>
  /** `activity` is the project activity entry's data, or `null` when another entry already records the comment. */
  add(input: {
    readonly comment: NewApprovalComment
    readonly activity: Readonly<Record<string, unknown>> | null
  }): Promise<ApprovalComment>
}

/** The people to tell about a client's comment. */
export interface ClientCommentEvent {
  readonly subject: ApprovalSubject
  readonly subjectId: Id
  readonly commentId: Id
  readonly title: string
  readonly project: { readonly id: Id; readonly name: string }
  readonly recipientIds: readonly Id[]
}
