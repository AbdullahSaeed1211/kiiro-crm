import { asId, type Id } from '@ops/kernel'
import type {
  ClientAnswerEvent,
  ClientApprovalDeps,
  ClientApprovalProject,
  ApprovalComment,
  ApprovalCommentStore,
  ClientApprovalStore,
  ClientCommentEvent,
  ClientFile,
  ContentItemRecord,
  DeliverableRecord,
} from '../src'

/** An in-memory portal store: two companies, so tests can prove one cannot reach the other's work. */
const ACME = asId('acme')
export const OTHER = asId('other')
const project: ClientApprovalProject = { id: asId('p1'), name: 'Website', ownerId: asId('manager'), memberIds: [] }
const otherProject: ClientApprovalProject = { id: asId('p2'), name: 'Other', ownerId: asId('manager'), memberIds: [] }
const organizationOf = (projectId: Id): Id => (projectId === project.id ? ACME : OTHER)

const deliverable = (extra: Partial<DeliverableRecord> = {}): DeliverableRecord => ({
  id: asId('d1'),
  projectId: project.id,
  title: 'Logo',
  ownerId: asId('staff'),
  status: 'sent_to_client',
  description: null,
  linkUrl: null,
  attachmentId: null,
  sentAt: 5,
  respondedAt: null,
  respondedBy: null,
  respondedByContactId: null,
  responseNote: null,
  createdAt: 1,
  updatedAt: 7,
  ...extra,
})

export const contentItem = (extra: Partial<ContentItemRecord> = {}): ContentItemRecord => ({
  id: asId('c1'),
  projectId: project.id,
  title: 'Post',
  body: 'Caption',
  channel: 'Instagram',
  publishAt: 100,
  status: 'awaiting_approval',
  ownerId: asId('staff'),
  approvalSentAt: 5,
  respondedAt: null,
  respondedByContactId: null,
  responseNote: null,
  createdAt: 1,
  updatedAt: 7,
  ...extra,
})

/** Applies a compare-and-set write like the real store: only while `updatedAt` still matches. */
function cas<T extends { id: Id; updatedAt: number }>(rows: Map<Id, T>, input: { record: T; patch: Partial<T> }) {
  const current = rows.get(input.record.id)
  if (current?.updatedAt !== input.record.updatedAt) return undefined
  const next = { ...current, ...input.patch, updatedAt: current.updatedAt + 1 }
  rows.set(next.id, next)
  return next
}

const projectFor = (projectId: Id) => (projectId === project.id ? project : otherProject)

/** Whether the record's project belongs to the organization. */
const inOrganization = (organizationId: Id, record: { projectId: Id } | undefined): boolean =>
  record !== undefined && organizationOf(record.projectId) === organizationId

export const PHOTO: ClientFile = {
  id: asId('a1'),
  name: 'logo.png',
  mime: 'image/png',
  sizeBytes: 12,
  storageKey: 'k1',
}

/** An in-memory thread store; each add also records the activity it was given. */
function memoryComments(activity: Record<string, unknown>[], comments: ApprovalComment[]): ApprovalCommentStore {
  return {
    list: (subject, ids) =>
      Promise.resolve(comments.filter((row) => row.subject === subject && ids.includes(row.subjectId))),
    add: ({ comment, activity: entry }) => {
      const saved: ApprovalComment = {
        id: asId(`m${String(comments.length + 1)}`),
        subject: comment.subject,
        subjectId: comment.subjectId,
        projectId: comment.projectId,
        side: comment.side,
        authorName: comment.authorName,
        body: comment.body,
        createdAt: comment.createdAt,
      }
      comments.push(saved)
      if (entry !== null) activity.push(entry)
      return Promise.resolve(saved)
    },
  }
}

export interface Memory {
  readonly deps: ClientApprovalDeps
  readonly deliverables: Map<Id, DeliverableRecord>
  readonly content: Map<Id, ContentItemRecord>
  readonly activity: Record<string, unknown>[]
  readonly events: ClientAnswerEvent[]
  readonly comments: ApprovalComment[]
  readonly commentEvents: ClientCommentEvent[]
}

interface Rows {
  readonly deliverables: Map<Id, DeliverableRecord>
  readonly content: Map<Id, ContentItemRecord>
  readonly activity: Record<string, unknown>[]
}

function memoryStore({ deliverables, content, activity }: Rows): ClientApprovalStore {
  return {
    listForOrganization: () => Promise.resolve([]),
    listContentForOrganization: () => Promise.resolve([]),
    find: (organizationId, id) => {
      const found = deliverables.get(id)
      const visible = found !== undefined && inOrganization(organizationId, found)
      return Promise.resolve(visible ? { deliverable: found, project: projectFor(found.projectId) } : undefined)
    },
    findContent: (organizationId, id) => {
      const found = content.get(id)
      const visible = found !== undefined && inOrganization(organizationId, found)
      return Promise.resolve(visible ? { item: found, project: projectFor(found.projectId) } : undefined)
    },
    save: (input) => {
      const saved = cas(deliverables, input)
      if (saved !== undefined) activity.push(input.activity)
      return Promise.resolve(saved)
    },
    findFile: (organizationId, id) => {
      const carried = [...deliverables.values()].some(
        (row) => row.attachmentId === id && row.status !== 'draft' && inOrganization(organizationId, row),
      )
      return Promise.resolve(carried && id === PHOTO.id ? PHOTO : undefined)
    },
    saveContent: (input) => {
      const saved = cas(content, input)
      if (saved !== undefined) activity.push(input.activity)
      return Promise.resolve(saved)
    },
  }
}

/** Changes the one stored deliverable, so a test can make it a draft or give it a file. */
export function patchDeliverable(memory: Memory, patch: Partial<DeliverableRecord>): void {
  const id = asId('d1')
  memory.deliverables.set(id, { ...deliverable(), ...memory.deliverables.get(id), ...patch })
}

/** Changes the one stored content item. */
export function patchContent(memory: Memory, patch: Partial<ContentItemRecord>): void {
  const id = asId('c1')
  memory.content.set(id, { ...contentItem(), ...memory.content.get(id), ...patch })
}

export function memoryApproval(options: { readonly allowed?: boolean } = {}): Memory {
  const rows: Rows = {
    deliverables: new Map<Id, DeliverableRecord>([[asId('d1'), deliverable()]]),
    content: new Map<Id, ContentItemRecord>([[asId('c1'), contentItem()]]),
    activity: [],
  }
  const events: ClientAnswerEvent[] = []
  const comments: ApprovalComment[] = []
  const commentEvents: ClientCommentEvent[] = []
  const deps: ClientApprovalDeps = {
    store: memoryStore(rows),
    comments: memoryComments(rows.activity, comments),
    clock: { now: () => 50 },
    allow: () => ({ allowed: options.allowed ?? true, retryAfterSeconds: 42 }),
    notify: (event) => {
      events.push(event)
      return Promise.resolve()
    },
    notifyComment: (event) => {
      commentEvents.push(event)
      return Promise.resolve()
    },
  }
  return { deps, ...rows, events, comments, commentEvents }
}

export const who = (organizationId: Id = ACME) => ({
  linkId: asId('link'),
  organizationId,
  contactId: asId('contact'),
  name: 'Pat Client',
})
