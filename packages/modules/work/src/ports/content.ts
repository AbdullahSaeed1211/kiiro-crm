import type { Id } from '@ops/kernel'

/** The middle three track client approval; the client sets `approved` and `changes_requested`. */
export type ContentStatus = 'draft' | 'awaiting_approval' | 'changes_requested' | 'approved' | 'scheduled' | 'published'
export interface ContentItemRecord {
  readonly id: Id
  readonly projectId: Id
  readonly title: string
  readonly body: string | null
  readonly channel: string | null
  readonly publishAt: number | null
  readonly status: ContentStatus
  readonly ownerId: Id
  /** When it was last sent to the client for approval; `null` if it never was. */
  readonly approvalSentAt: number | null
  readonly respondedAt: number | null
  readonly respondedByContactId: Id | null
  readonly responseNote: string | null
  readonly createdAt: number
  readonly updatedAt: number
}
