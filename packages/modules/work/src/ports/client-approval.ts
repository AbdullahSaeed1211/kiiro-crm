import type { Clock, Id } from '@ops/kernel'
import type { ApprovalComment, ApprovalCommentStore, ClientCommentEvent } from './approval-comments'
import type { ContentItemRecord, ContentStatus, DeliverableRecord, DeliverableStatus } from './work'

/** A file the client may open, shown by name and size. */
export interface ClientAttachment {
  readonly id: Id
  readonly name: string
  readonly mime: string
  readonly sizeBytes: number
}

/** A client file with where the bytes live; the storage key never reaches a page. */
export interface ClientFile extends ClientAttachment {
  readonly storageKey: string
}

/** A deliverable as the client sees it: no owner, assignees or internal notes. Times are epoch ms. */
export interface ClientDeliverable {
  readonly id: Id
  readonly projectId: Id
  readonly projectName: string
  readonly title: string
  readonly description: string | null
  readonly linkUrl: string | null
  readonly attachment: ClientAttachment | null
  readonly status: DeliverableStatus
  readonly sentAt: number | null
  readonly respondedAt: number | null
  readonly responseNote: string | null
  /** The version an answer must carry; it changes whenever the deliverable is edited or re-sent. */
  readonly version: number
  readonly comments: readonly ApprovalComment[]
}

/** A content item as the client sees it: the caption as written, no owner or internal fields. */
export interface ClientContentItem {
  readonly id: Id
  readonly projectId: Id
  readonly projectName: string
  readonly title: string
  readonly caption: string | null
  readonly channel: string | null
  readonly publishAt: number | null
  readonly status: ContentStatus
  readonly sentAt: number | null
  readonly respondedAt: number | null
  readonly responseNote: string | null
  readonly version: number
  readonly comments: readonly ApprovalComment[]
}

/** Who answered: the portal link and the contact it was sent to. */
export interface ClientAnswerer {
  readonly linkId: Id
  readonly organizationId: Id
  readonly contactId: Id
  readonly name: string
}

export interface ClientApprovalProject {
  readonly id: Id
  readonly name: string
  readonly ownerId: Id | null
  readonly memberIds: readonly Id[]
}

/** The people to tell about a client's answer; `count` is above one for a batch approval. */
export interface ClientAnswerEvent {
  readonly kind: 'deliverable' | 'content'
  readonly subjectId: Id
  readonly title: string
  readonly version: number
  readonly count: number
  readonly project: ClientApprovalProject
  readonly decision: 'approve' | 'request_changes'
  readonly recipientIds: readonly Id[]
}

interface SaveInput<T> {
  readonly record: T
  readonly patch: Readonly<Partial<T>>
  readonly activity: Readonly<Record<string, unknown>>
  readonly occurredAt: number
}

/** Reads and writes for the public portal. Every read is narrowed to one organization. */
export interface ClientApprovalStore {
  listForOrganization(organizationId: Id): Promise<readonly Omit<ClientDeliverable, 'comments'>[]>
  /** The deliverable only when its project belongs to the organization. */
  find(
    organizationId: Id,
    deliverableId: Id,
  ): Promise<{ readonly deliverable: DeliverableRecord; readonly project: ClientApprovalProject } | undefined>
  /** Compare-and-set on the record's `updatedAt`, with the project activity entry in the same unit; `undefined` when it changed meanwhile. */
  save(input: SaveInput<DeliverableRecord>): Promise<DeliverableRecord | undefined>
  listContentForOrganization(organizationId: Id): Promise<readonly Omit<ClientContentItem, 'comments'>[]>
  findContent(
    organizationId: Id,
    contentItemId: Id,
  ): Promise<{ readonly item: ContentItemRecord; readonly project: ClientApprovalProject } | undefined>
  saveContent(input: SaveInput<ContentItemRecord>): Promise<ContentItemRecord | undefined>
  /** The file only when a deliverable the organization can currently see carries it. */
  findFile(organizationId: Id, attachmentId: Id): Promise<ClientFile | undefined>
}

export interface ClientApprovalDeps {
  readonly store: ClientApprovalStore
  readonly comments: ApprovalCommentStore
  readonly clock: Clock
  /** Counts one attempt for `key` and says whether it may go ahead. */
  readonly allow: (key: string) => { readonly allowed: boolean; readonly retryAfterSeconds: number }
  readonly notify?: (event: ClientAnswerEvent) => Promise<void>
  readonly notifyComment?: (event: ClientCommentEvent) => Promise<void>
}
