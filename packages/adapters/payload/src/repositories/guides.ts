import type {
  GuideAppliesTo,
  GuideListQuery,
  GuideMatchCandidate,
  GuideRecord,
  GuideRepository,
  GuideStatus,
  GuideSummary,
  GuideTaskFacts,
  GuideVersion,
  GuideWrite,
} from '@ops/module-work'
import { GUIDE_RECORD_TYPES, GUIDE_STATUSES } from '@ops/module-work'
import type { PayloadRequest, Where } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { fieldOf, idOf, msOf, numberOf, oneOf, textOf, type Doc } from './documents'
import { createAsSystem } from './local-api'
import { writeIfUnchanged } from './conditional-write'

const collection = COLLECTIONS.guides
const SUMMARY = {
  id: true,
  title: true,
  status: true,
  version: true,
  updatedAt: true,
  recordType: true,
  projectId: true,
  groupId: true,
  keywords: true,
} as const

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

function appliesToOf(doc: Doc): GuideAppliesTo {
  return {
    recordType: oneOf(GUIDE_RECORD_TYPES, fieldOf(doc, 'recordType')) ?? null,
    projectId: textOf(doc, 'projectId') ?? null,
    groupId: textOf(doc, 'groupId') ?? null,
    keywords: strings(fieldOf(doc, 'keywords')),
  }
}

function summaryOf(doc: Doc): GuideSummary {
  return {
    id: String(fieldOf(doc, 'id')),
    title: textOf(doc, 'title') ?? '',
    status: oneOf<GuideStatus>(GUIDE_STATUSES, fieldOf(doc, 'status')) ?? 'draft',
    version: numberOf(doc, 'version') ?? 1,
    updatedAt: msOf(fieldOf(doc, 'updatedAt')) ?? 0,
    appliesTo: appliesToOf(doc),
  }
}

function historyOf(value: unknown): GuideVersion[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return []
    const version = numberOf(item, 'version')
    if (version === null) return []
    const editor = textOf(item, 'editedById')
    return [
      {
        version,
        title: textOf(item, 'title') ?? '',
        body: textOf(item, 'body') ?? '',
        editedById: editor ?? null,
        editedAt: numberOf(item, 'editedAt') ?? 0,
      },
    ]
  })
}

function recordOf(doc: Doc): GuideRecord {
  return {
    ...summaryOf(doc),
    body: textOf(doc, 'body') ?? '',
    history: historyOf(fieldOf(doc, 'history')),
    updatedById: idOf(fieldOf(doc, 'updatedBy')) ?? null,
  }
}

// Flattens appliesTo into its columns; keys must be table columns for the compare-and-set write.
function columnsOf(data: GuideWrite): Record<string, unknown> {
  const { appliesTo, updatedById, history, ...rest } = data
  return {
    ...rest,
    recordType: appliesTo.recordType,
    projectId: appliesTo.projectId,
    groupId: appliesTo.groupId,
    keywords: [...appliesTo.keywords],
    history: history.map((entry) => ({ ...entry })),
    updatedBy: updatedById,
  }
}

// Unset appliesTo fields mean "any", so they match every value.
const orNull = (field: string, value: string | null): Where =>
  value === null
    ? { [field]: { exists: false } }
    : { or: [{ [field]: { exists: false } }, { [field]: { equals: value } }] }

function listWhere(query: GuideListQuery): Where {
  const and: Where[] = [{ status: query.status === undefined ? { not_equals: 'archived' } : { equals: query.status } }]
  if (query.recordType !== undefined) and.push(orNull('recordType', query.recordType))
  if (query.q !== undefined) and.push({ title: { like: query.q } })
  return { and }
}

interface Find {
  readonly collection: typeof collection | typeof COLLECTIONS.tasks
  readonly where: Where
  // Without a limit every match is read (in chunks of 90); installPagedFind treats pagination:false as "all".
  readonly limit?: number
  readonly select?: Readonly<Record<string, true>>
}

// One user-scoped read with only the selected columns, so history never loads for lists or matches.
async function findAsUser(req: PayloadRequest, query: Find): Promise<Doc[]> {
  const { docs } = await req.payload.find({
    ...query,
    ...(query.select === undefined ? {} : { select: { ...query.select } }),
    sort: '-updatedAt',
    pagination: query.limit !== undefined,
    depth: 0,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return docs
}

async function taskFacts(req: PayloadRequest, taskId: string): Promise<GuideTaskFacts | undefined> {
  const select = { title: true, description: true, project: true, group: true } as const
  const [doc] = await findAsUser(req, {
    collection: COLLECTIONS.tasks,
    where: { id: { equals: taskId } },
    select,
  })
  if (doc === undefined) return undefined
  return {
    title: textOf(doc, 'title') ?? '',
    description: textOf(doc, 'description') ?? '',
    projectId: idOf(fieldOf(doc, 'project')) ?? null,
    groupId: idOf(fieldOf(doc, 'group')) ?? null,
  }
}

async function matchCandidates(req: PayloadRequest, task: GuideTaskFacts): Promise<GuideMatchCandidate[]> {
  const where: Where = {
    and: [
      { status: { equals: 'active' } },
      orNull('projectId', task.projectId),
      orNull('groupId', task.groupId),
      orNull('recordType', 'task'),
    ],
  }
  const docs = await findAsUser(req, { collection, where, select: { ...SUMMARY, body: true } })
  return docs.map((doc) => ({ ...summaryOf(doc), body: textOf(doc, 'body') ?? '' }))
}

// Compare-and-set without a re-read: the returned record is what was written.
async function update(
  req: PayloadRequest,
  { id, expectedUpdatedAt, data }: { id: string; expectedUpdatedAt: number; data: GuideWrite },
): Promise<GuideRecord | undefined> {
  const updatedAt = Math.max(Date.now(), expectedUpdatedAt + 1)
  const written = await writeIfUnchanged(req.payload, {
    collection,
    id,
    expectedUpdatedAt: new Date(expectedUpdatedAt).toISOString(),
    updatedAt: new Date(updatedAt).toISOString(),
    data: columnsOf(data),
  })
  return written ? { id, ...data, updatedAt } : undefined
}

// Reads use the request user's access; writes are command-authorized system writes.
export function createGuideRepository(req: PayloadRequest): GuideRepository {
  return {
    list: async (query) =>
      (await findAsUser(req, { collection, where: listWhere(query), limit: query.limit, select: SUMMARY })).map(
        summaryOf,
      ),
    get: async (id) => {
      const [doc] = await findAsUser(req, { collection, where: { id: { equals: id } } })
      return doc === undefined ? undefined : recordOf(doc)
    },
    create: async (data) => recordOf(await createAsSystem(req, collection, columnsOf(data))),
    update: (id, expectedUpdatedAt, data) => update(req, { id, expectedUpdatedAt, data }),
    taskFacts: (taskId) => taskFacts(req, taskId),
    matchCandidates: (task) => matchCandidates(req, task),
  }
}
