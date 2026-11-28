import type { LapsedLease, LeaseSweepStore, QueueCriteria, QueuePage, QueueRow, WorkRepository } from '@ops/module-work'
import type { StageCategory, Workflow } from '@ops/platform'
import { createLocalReq, type Payload, type PayloadRequest, type Sort, type Where } from 'payload'
import { PRIORITY_VALUES } from '../collections/values'
import { COLLECTIONS, FIELDS, RECORD_TYPES } from '../contracts/names'
import { fieldOf, idOf, msOf, numberOf, oneOf, textOf, type Doc } from './documents'
import { saveTaskClaim } from './task-claim-write'
import { lastCompletion, saveTaskCompletion } from './task-completion-write'
import { toWorkflow } from './workflow-mapping'

const QUEUE_SELECT = {
  title: true,
  priority: true,
  dueAt: true,
  project: true,
  relatedType: true,
  relatedId: true,
  description: true,
  rank: true,
  updatedAt: true,
} as const

// Every task workflow the actor can read, in one query.
export async function taskWorkflows(req: PayloadRequest): Promise<readonly Workflow[]> {
  const found = await req.payload.find({
    collection: COLLECTIONS.workflows,
    where: { recordType: { equals: RECORD_TYPES.tasks } },
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return found.docs.flatMap((doc) => toWorkflow(doc) ?? [])
}

export const stageIdsIn = (workflows: readonly Workflow[], categories: readonly StageCategory[]): string[] =>
  workflows
    .flatMap((workflow) => workflow.stages.filter((stage) => categories.includes(stage.category)))
    .map((s) => s.id)

function queueWhere(criteria: QueueCriteria, workflows: readonly Workflow[]): Where {
  const clauses: Where[] = [
    { ownerOnly: { not_equals: true } },
    { blockedReason: { exists: false } },
    { waitingOnId: { exists: false } },
    {
      or: [
        {
          and: [
            { primaryAssigneeId: { exists: false } },
            { stageId: { in: stageIdsIn(workflows, criteria.categories) } },
          ],
        },
        {
          and: [
            { leaseExpiresAt: { less_than: criteria.now } },
            { stageId: { in: stageIdsIn(workflows, criteria.lapsedCategories) } },
          ],
        },
      ],
    },
  ]
  if (criteria.projectId !== undefined) clauses.push({ [FIELDS.project]: { equals: criteria.projectId } })
  if (criteria.groupId !== undefined) clauses.push({ [FIELDS.group]: { equals: criteria.groupId } })
  if (criteria.minPriorityWeight !== undefined)
    clauses.push({ priorityWeight: { greater_than_equal: criteria.minPriorityWeight } })
  return { and: clauses }
}

function queueRefs(doc: Doc) {
  return {
    projectId: idOf(fieldOf(doc, FIELDS.project)) ?? null,
    relatedType: textOf(doc, 'relatedType') ?? null,
    relatedId: idOf(fieldOf(doc, 'relatedId')) ?? null,
  }
}

function queueRow(doc: Doc): QueueRow[] {
  const id = idOf(fieldOf(doc, 'id'))
  const updatedAt = msOf(fieldOf(doc, 'updatedAt'))
  if (id === undefined || updatedAt === undefined) return []
  return [
    {
      id,
      title: textOf(doc, 'title') ?? '',
      priority: oneOf(PRIORITY_VALUES, fieldOf(doc, 'priority')) ?? 'none',
      dueAt: numberOf(doc, 'dueAt'),
      ...queueRefs(doc),
      description: textOf(doc, 'description') ?? null,
      rank: textOf(doc, 'rank') ?? '',
      updatedAt,
    },
  ]
}

// Paginated on purpose: the paged-find wrapper reads every row for `pagination: false`; page 1 also counts the matches.
async function scopedRows(req: PayloadRequest, query: { where: Where; sort: Sort; limit: number }) {
  const found = await req.payload.find({
    collection: COLLECTIONS.tasks,
    ...query,
    select: QUEUE_SELECT,
    page: 1,
    depth: 0,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return { rows: found.docs.flatMap(queueRow), total: found.totalDocs }
}

// Dated and undated tasks are read apart so no due date sorts last; the module merges them.
async function findQueue(req: PayloadRequest, criteria: QueueCriteria): Promise<QueuePage> {
  const where = queueWhere(criteria, await taskWorkflows(req))
  const { limit } = criteria
  const [dated, undated] = await Promise.all([
    scopedRows(req, {
      where: { and: [where, { dueAt: { exists: true } }] },
      sort: ['-priorityWeight', 'dueAt', 'rank', 'id'],
      limit,
    }),
    scopedRows(req, {
      where: { and: [where, { dueAt: { exists: false } }] },
      sort: ['-priorityWeight', 'rank', 'id'],
      limit,
    }),
  ])
  return { rows: [...dated.rows, ...undated.rows], total: dated.total + undated.total }
}

function leaseState(doc: Doc) {
  const updatedAt = msOf(fieldOf(doc, 'updatedAt'))
  const leaseExpiresAt = numberOf(doc, 'leaseExpiresAt')
  if (updatedAt === undefined || leaseExpiresAt === null) return undefined
  return { updatedAt, leaseExpiresAt, stageEnteredAt: numberOf(doc, 'stageEnteredAt') ?? updatedAt }
}

function lapsedLease(doc: Doc): LapsedLease[] {
  const id = idOf(fieldOf(doc, 'id'))
  const workflowId = idOf(fieldOf(doc, 'workflow'))
  const stageId = idOf(fieldOf(doc, 'stageId'))
  const state = leaseState(doc)
  if (id === undefined || workflowId === undefined || stageId === undefined || state === undefined) return []
  return [{ id, workflowId, stageId, ...state, primaryAssigneeId: idOf(fieldOf(doc, 'primaryAssigneeId')) ?? null }]
}

export const queueMethods = (
  req: PayloadRequest,
): Pick<WorkRepository, 'findQueue' | 'saveTaskClaim' | 'saveTaskCompletion' | 'lastCompletion'> => ({
  findQueue: (criteria) => findQueue(req, criteria),
  saveTaskClaim: (write) => saveTaskClaim(req, write),
  saveTaskCompletion: (write) => saveTaskCompletion(req, write),
  lastCompletion: (taskId) => lastCompletion(req, taskId),
})

// System reads and writes for the cron sweep; there is no signed-in user.
export async function createLeaseSweepStore(payload: Payload): Promise<LeaseSweepStore> {
  const req = await createLocalReq({}, payload)
  return {
    listLapsedLeases: async (now, limit) => {
      const found = await payload.find({
        collection: COLLECTIONS.tasks,
        where: { leaseExpiresAt: { less_than: now } },
        sort: ['leaseExpiresAt', 'id'],
        limit,
        page: 1,
        depth: 0,
        overrideAccess: true,
        req,
      })
      return found.docs.flatMap(lapsedLease)
    },
    loadWorkflow: async (id) => {
      const found = await payload.find({
        collection: COLLECTIONS.workflows,
        where: { id: { equals: id } },
        limit: 1,
        pagination: false,
        depth: 0,
        overrideAccess: true,
        req,
      })
      const doc = found.docs[0]
      return doc === undefined ? undefined : toWorkflow(doc)
    },
    saveTaskClaim: (write) => saveTaskClaim(req, write),
  }
}
