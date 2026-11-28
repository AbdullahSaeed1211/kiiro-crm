import type { PayloadRequest, Sort, Where } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import type { ProjectRecord, TaskRecord, WorkTaskRecord } from '@ops/module-work'
import type { StageCategory, Workflow } from '@ops/platform'
import { toProjectRecord, toTaskRecord, toWorkTaskRecord } from './task-mapping'
import { findAsUser, pageAsUser } from './local-api'
import { fieldOf, idOf, type Doc } from './documents'
import { toWorkflow } from './workflow-mapping'

export interface TaskPageOptions {
  readonly where: Where
  readonly sort: Sort
  readonly page: number
  readonly limit: number
}

export interface TaskPageResult {
  readonly records: readonly TaskRecord[]
  readonly total: number
}

function andWhere(...clauses: readonly Where[]): Where {
  return clauses.length === 1 ? (clauses[0] ?? {}) : { and: [...clauses] }
}

export async function taskPage(req: PayloadRequest, options: TaskPageOptions): Promise<TaskPageResult> {
  const { where, sort, page, limit } = options
  return pageAsUser(req, { collection: COLLECTIONS.tasks, where, sort, page, limit }, toTaskRecord)
}

/**
 * Count tasks matching a where clause.
 */
async function countTasks(req: PayloadRequest, where: Where): Promise<number> {
  const result = await req.payload.count({
    collection: COLLECTIONS.tasks,
    where,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return result.totalDocs
}

/**
 * Paginate within a subset: handles offset when some results are in an earlier partition.
 * Returns the slice of records needed at the given offset/limit within the partition.
 */
async function pageWithinPartition(
  req: PayloadRequest,
  options: { where: Where; sort: Sort; partitionOffset: number; limit: number },
): Promise<TaskRecord[]> {
  const page = Math.floor(options.partitionOffset / options.limit) + 1
  const sliceStart = options.partitionOffset % options.limit
  const sliceEnd = sliceStart + options.limit
  const result = await taskPage(req, { where: options.where, sort: options.sort, page, limit: options.limit })
  return result.records.slice(sliceStart, sliceEnd)
}

// One read per workflow per request: mapping a task and moving it both need its workflow.
const workflowReads = new WeakMap<PayloadRequest, Map<string, Promise<Workflow | undefined>>>()

export function findWorkflow(req: PayloadRequest, where: Where): Promise<Workflow | undefined> {
  const reads = workflowReads.get(req) ?? new Map<string, Promise<Workflow | undefined>>()
  workflowReads.set(req, reads)
  const key = JSON.stringify(where)
  const cached = reads.get(key)
  if (cached !== undefined) return cached
  const read = findAsUser(req, { collection: COLLECTIONS.workflows, where, sort: 'createdAt', limit: 1 }).then(
    ([doc]) => (doc ? toWorkflow(doc) : undefined),
  )
  reads.set(key, read)
  return read
}

async function workflowFor(req: PayloadRequest, doc: Doc) {
  const workflowId = idOf(fieldOf(doc, 'workflow'))
  return workflowId === undefined ? undefined : findWorkflow(req, { id: { equals: String(workflowId) } })
}

/** Maps a stage-tracked document through its workflow; `undefined` when its stage is not in that workflow. */
async function mapStaged<T>(
  req: PayloadRequest,
  doc: Doc,
  toRecord: (doc: Doc, category: StageCategory) => T | undefined,
): Promise<T | undefined> {
  const workflow = await workflowFor(req, doc)
  const stage = workflow?.stages.find((item) => item.id === idOf(fieldOf(doc, 'stageId')))
  return stage === undefined ? undefined : toRecord(doc, stage.category)
}

export const mapProject = (req: PayloadRequest, doc: Doc): Promise<ProjectRecord | undefined> =>
  mapStaged(req, doc, toProjectRecord)

export const mapTask = (req: PayloadRequest, doc: Doc): Promise<WorkTaskRecord | undefined> =>
  mapStaged(req, doc, toWorkTaskRecord)

export async function richTasks(req: PayloadRequest, docs: readonly Doc[]): Promise<readonly WorkTaskRecord[]> {
  const workflowIds = [...new Set(docs.flatMap((doc) => idOf(fieldOf(doc, 'workflow')) ?? []))]
  if (workflowIds.length === 0) return []
  const workflowDocs = await findAsUser(req, {
    collection: COLLECTIONS.workflows,
    where: { id: { in: workflowIds } },
    limit: workflowIds.length,
  })
  const workflows = new Map(
    workflowDocs.flatMap((doc) => {
      const workflow = toWorkflow(doc)
      return workflow === undefined ? [] : [[String(workflow.id), workflow] as const]
    }),
  )
  return docs.flatMap((doc) => {
    const workflowId = idOf(fieldOf(doc, 'workflow'))
    const stageId = idOf(fieldOf(doc, 'stageId'))
    const stage =
      workflowId === undefined || stageId === undefined
        ? undefined
        : workflows.get(String(workflowId))?.stages.find((item) => item.id === stageId)
    if (stage === undefined) return []
    const task = toWorkTaskRecord(doc, stage.category)
    return task === undefined ? [] : [task]
  })
}

export async function taskPageWithNullsLast(
  req: PayloadRequest,
  options: { where: Where; sort: Sort; page: number; limit: number },
): Promise<TaskPageResult> {
  const withDue = andWhere(options.where, { dueAt: { not_equals: null } })
  const withoutDue = andWhere(options.where, { dueAt: { equals: null } })
  const [withDueCount, withoutDueCount] = await Promise.all([countTasks(req, withDue), countTasks(req, withoutDue)])
  const total = withDueCount + withoutDueCount
  const offset = (options.page - 1) * options.limit
  if (offset >= total) return { records: [], total }

  const records: TaskRecord[] = []
  if (offset < withDueCount) {
    const partition = await pageWithinPartition(req, {
      where: withDue,
      sort: options.sort,
      partitionOffset: offset,
      limit: options.limit,
    })
    records.push(...partition.slice(0, Math.min(partition.length, options.limit)))
  }

  if (records.length < options.limit && offset + records.length >= withDueCount) {
    const noDueOffset = Math.max(0, offset - withDueCount)
    const partition = await pageWithinPartition(req, {
      where: withoutDue,
      sort: 'id',
      partitionOffset: noDueOffset,
      limit: options.limit,
    })
    records.push(...partition.slice(0, options.limit - records.length))
  }

  return { records, total }
}
