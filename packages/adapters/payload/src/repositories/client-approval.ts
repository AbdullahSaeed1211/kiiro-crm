import type { Id } from '@ops/kernel'
import type {
  ClientApprovalProject,
  ClientApprovalStore,
  ClientAttachment,
  ClientContentItem,
  ClientDeliverable,
  ClientFile,
  ContentItemRecord,
} from '@ops/module-work'
import type { CollectionSlug, PayloadRequest, Where } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { createUnitOfWork } from '../uow/unit-of-work'
import { mapContentItem, mapDeliverable } from './agency-work'
import { writeIfUnchanged } from './conditional-write'
import { fieldOf, idOf, idsOf, numberOf, textOf, type Doc } from './documents'
import { createAsSystem } from './local-api'

const MAX_SHOWN = 100
const SHOWN_STATUSES = ['sent_to_client', 'approved', 'changes_requested']
const CONTENT_SHOWN = ['awaiting_approval', 'approved', 'changes_requested', 'scheduled', 'published']

async function findAsSystem(req: PayloadRequest, query: { collection: CollectionSlug; where: Where; sort?: string }) {
  const { collection, where, sort } = query
  const page = await req.payload.find({
    collection,
    where,
    limit: MAX_SHOWN,
    depth: 0,
    overrideAccess: true,
    req,
    ...(sort === undefined ? {} : { sort }),
  })
  return page.docs
}

function toProject(doc: Doc): ClientApprovalProject | undefined {
  const id = idOf(fieldOf(doc, 'id'))
  if (id === undefined) return undefined
  return {
    id,
    name: textOf(doc, 'name') ?? '',
    ownerId: idOf(fieldOf(doc, 'owner')) ?? null,
    memberIds: idsOf(fieldOf(doc, 'members')),
  }
}

function toFile(doc: Doc): ClientFile | undefined {
  const id = idOf(fieldOf(doc, 'id'))
  const storageKey = textOf(doc, 'fileKey')
  if (id === undefined || storageKey === undefined) return undefined
  return {
    id,
    name: textOf(doc, 'fileName') ?? '',
    mime: textOf(doc, 'mime') ?? 'application/octet-stream',
    sizeBytes: numberOf(doc, 'sizeBytes') ?? 0,
    storageKey,
  }
}

const toAttachment = (file: ClientFile): ClientAttachment => ({
  id: file.id,
  name: file.name,
  mime: file.mime,
  sizeBytes: file.sizeBytes,
})

async function attachmentsById(
  req: PayloadRequest,
  ids: readonly Id[],
): Promise<ReadonlyMap<string, ClientAttachment>> {
  if (ids.length === 0) return new Map()
  const docs = await findAsSystem(req, { collection: COLLECTIONS.attachments, where: { id: { in: [...ids] } } })
  const files = docs.flatMap((doc) => toFile(doc) ?? [])
  return new Map(files.map((file) => [String(file.id), toAttachment(file)] as const))
}

async function listForOrganization(
  req: PayloadRequest,
  organizationId: Id,
): Promise<Omit<ClientDeliverable, 'comments'>[]> {
  const projectDocs = await findAsSystem(req, {
    collection: COLLECTIONS.projects,
    where: { organization: { equals: organizationId } },
  })
  const projects = new Map(projectDocs.flatMap((doc) => toProject(doc) ?? []).map((project) => [project.id, project]))
  if (projects.size === 0) return []
  const docs = await findAsSystem(req, {
    collection: COLLECTIONS.deliverables,
    where: { and: [{ project: { in: [...projects.keys()] } }, { status: { in: SHOWN_STATUSES } }] },
    sort: '-sentAt',
  })
  const records = docs.flatMap((doc) => mapDeliverable(doc) ?? [])
  const files = await attachmentsById(
    req,
    records.flatMap((record) => record.attachmentId ?? []),
  )
  return records.map((record) => ({
    id: record.id,
    projectId: record.projectId,
    projectName: projects.get(record.projectId)?.name ?? '',
    title: record.title,
    description: record.description,
    linkUrl: record.linkUrl,
    attachment: record.attachmentId === null ? null : (files.get(record.attachmentId) ?? null),
    status: record.status,
    sentAt: record.sentAt,
    respondedAt: record.respondedAt,
    responseNote: record.responseNote,
    version: record.updatedAt,
  }))
}

async function projectOf(req: PayloadRequest, organizationId: Id, projectId: Id) {
  const [doc] = await findAsSystem(req, {
    collection: COLLECTIONS.projects,
    where: { and: [{ id: { equals: projectId } }, { organization: { equals: organizationId } }] },
  })
  return doc === undefined ? undefined : toProject(doc)
}

async function find(req: PayloadRequest, organizationId: Id, deliverableId: Id) {
  const [doc] = await findAsSystem(req, {
    collection: COLLECTIONS.deliverables,
    where: { id: { equals: deliverableId } },
  })
  const deliverable = doc === undefined ? undefined : mapDeliverable(doc)
  if (deliverable === undefined) return undefined
  const project = await projectOf(req, organizationId, deliverable.projectId)
  return project === undefined ? undefined : { deliverable, project }
}

const COLUMN: Readonly<Record<string, string>> = { respondedByContactId: 'respondedByContact' }

interface Versioned {
  readonly id: Id
  readonly projectId: Id
  readonly updatedAt: number
}

/** Compare-and-set on the record's version and the project activity entry, as one unit. */
async function saveRecord(
  req: PayloadRequest,
  collection: typeof COLLECTIONS.deliverables | typeof COLLECTIONS.contentItems,
  input: {
    readonly record: Versioned
    readonly patch: Readonly<Record<string, unknown>>
    readonly activity: Readonly<Record<string, unknown>>
    readonly occurredAt: number
  },
): Promise<Doc | undefined> {
  const { record, patch, activity, occurredAt } = input
  return createUnitOfWork(req).run(async () => {
    const data = Object.fromEntries(Object.entries(patch).map(([key, value]) => [COLUMN[key] ?? key, value]))
    const written = await writeIfUnchanged(req.payload, {
      collection,
      id: record.id,
      expectedUpdatedAt: new Date(record.updatedAt).toISOString(),
      updatedAt: new Date(Math.max(Date.now(), record.updatedAt + 1)).toISOString(),
      data,
    })
    if (!written) return undefined
    await createAsSystem(req, COLLECTIONS.activity, {
      recordType: 'project',
      recordId: record.projectId,
      verb: 'field.changed',
      data: activity,
      occurredAt,
    })
    return (await findAsSystem(req, { collection, where: { id: { equals: record.id } } }))[0]
  })
}

function toClientContent(record: ContentItemRecord, projectName: string): Omit<ClientContentItem, 'comments'> {
  return {
    id: record.id,
    projectId: record.projectId,
    projectName,
    title: record.title,
    caption: record.body,
    channel: record.channel,
    publishAt: record.publishAt,
    status: record.status,
    sentAt: record.approvalSentAt,
    respondedAt: record.respondedAt,
    responseNote: record.responseNote,
    version: record.updatedAt,
  }
}

async function listContentForOrganization(
  req: PayloadRequest,
  organizationId: Id,
): Promise<Omit<ClientContentItem, 'comments'>[]> {
  const projectDocs = await findAsSystem(req, {
    collection: COLLECTIONS.projects,
    where: { organization: { equals: organizationId } },
  })
  const projects = new Map(projectDocs.flatMap((doc) => toProject(doc) ?? []).map((project) => [project.id, project]))
  if (projects.size === 0) return []
  const docs = await findAsSystem(req, {
    collection: COLLECTIONS.contentItems,
    where: {
      and: [
        { project: { in: [...projects.keys()] } },
        { approvalSentAt: { exists: true } },
        { status: { in: CONTENT_SHOWN } },
      ],
    },
    sort: 'publishAt',
  })
  return docs.flatMap((doc) => {
    const record = mapContentItem(doc)
    return record === undefined ? [] : [toClientContent(record, projects.get(record.projectId)?.name ?? '')]
  })
}

async function findContent(req: PayloadRequest, organizationId: Id, contentItemId: Id) {
  const [doc] = await findAsSystem(req, {
    collection: COLLECTIONS.contentItems,
    where: { id: { equals: contentItemId } },
  })
  const item = doc === undefined ? undefined : mapContentItem(doc)
  if (item === undefined) return undefined
  const project = await projectOf(req, organizationId, item.projectId)
  return project === undefined ? undefined : { item, project }
}

/** The file only when a deliverable the organization can see carries it, and it was uploaded to that deliverable's project. */
async function findFile(req: PayloadRequest, organizationId: Id, attachmentId: Id): Promise<ClientFile | undefined> {
  const [doc] = await findAsSystem(req, {
    collection: COLLECTIONS.attachments,
    where: { id: { equals: attachmentId } },
  })
  const file = doc === undefined ? undefined : toFile(doc)
  if (doc === undefined || file === undefined) return undefined
  const carriers = await findAsSystem(req, {
    collection: COLLECTIONS.deliverables,
    where: { and: [{ attachment: { equals: attachmentId } }, { status: { in: SHOWN_STATUSES } }] },
  })
  for (const carrier of carriers.flatMap((item) => mapDeliverable(item) ?? [])) {
    const inProject = textOf(doc, 'recordType') === 'project' && textOf(doc, 'recordId') === carrier.projectId
    if (inProject && (await projectOf(req, organizationId, carrier.projectId)) !== undefined) return file
  }
  return undefined
}

/** The client portal's reads and writes for deliverables. They run as the system; each is narrowed to one organization. */
export function createClientApprovalStore(req: PayloadRequest): ClientApprovalStore {
  return {
    listForOrganization: (organizationId) => listForOrganization(req, organizationId),
    find: (organizationId, deliverableId) => find(req, organizationId, deliverableId),
    save: async (input) => {
      const doc = await saveRecord(req, COLLECTIONS.deliverables, input)
      return doc === undefined ? undefined : mapDeliverable(doc)
    },
    listContentForOrganization: (organizationId) => listContentForOrganization(req, organizationId),
    findContent: (organizationId, contentItemId) => findContent(req, organizationId, contentItemId),
    findFile: (organizationId, attachmentId) => findFile(req, organizationId, attachmentId),
    saveContent: async (input) => {
      const doc = await saveRecord(req, COLLECTIONS.contentItems, input)
      return doc === undefined ? undefined : mapContentItem(doc)
    },
  }
}
