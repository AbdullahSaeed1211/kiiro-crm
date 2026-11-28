import { asId, err, invalidInput, ok, type Id } from '@ops/kernel'
import type { StageCategory, Workflow } from '@ops/platform'
import { claimable, excerpt, LAPSED_CATEGORIES, priorityWeight, QUEUE_CATEGORIES, queueOrder } from '../domain/queue'
import type { ClaimActivity, QueueRow, TaskClaimWrite } from '../ports/queue'
import type { WorkDeps, WorkResult, WorkTaskRecord } from '../ports/work'
import { claimTaskSchema, releaseTaskSchema, taskQueueSchema } from '../queue-schema'
import { fail, isManagerUp } from './input'

const NOT_FOUND = 'task not found'
const LOST = 'task was claimed or changed by someone else'

export type QueueTask = Omit<QueueRow, 'rank'>
export type ClaimedTask = Omit<QueueRow, 'rank'> & {
  readonly groupId: Id | null
  readonly stageId: Id
  readonly leaseExpiresAt: number
}

const queueView = (row: QueueRow): QueueTask => ({
  id: row.id,
  title: row.title,
  priority: row.priority,
  dueAt: row.dueAt,
  projectId: row.projectId,
  relatedType: row.relatedType,
  relatedId: row.relatedId,
  description: excerpt(row.description),
  updatedAt: row.updatedAt,
})

/** Tasks an agent may claim now, best first. */
export async function taskQueue(
  deps: WorkDeps,
  input: unknown,
): Promise<WorkResult<{ readonly tasks: readonly QueueTask[]; readonly total: number }>> {
  const parsed = taskQueueSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('queue filters are invalid', parsed.error.issues))
  const { limit, projectId, groupId, minPriority } = parsed.data
  const page = await deps.repo.findQueue({
    limit,
    now: deps.clock.now(),
    categories: QUEUE_CATEGORIES,
    lapsedCategories: LAPSED_CATEGORIES,
    ...(projectId === undefined ? {} : { projectId: asId(projectId) }),
    ...(groupId === undefined ? {} : { groupId: asId(groupId) }),
    ...(minPriority === undefined ? {} : { minPriorityWeight: priorityWeight(minPriority) }),
  })
  const tasks = [...page.rows].sort(queueOrder).slice(0, limit).map(queueView)
  return ok({ tasks, total: page.total })
}

const firstActive = (workflow: Workflow | undefined) => workflow?.stages.find((stage) => stage.category === 'active')

type StagedTask = Pick<
  WorkTaskRecord,
  'id' | 'workflowId' | 'stageId' | 'stageCategory' | 'stageEnteredAt' | 'updatedAt'
>

function stageMove(
  task: StagedTask,
  input: { readonly to: { id: Id; category: StageCategory }; readonly now: number; readonly actorId: Id | null },
) {
  const { to, now, actorId } = input
  const durationMs = Math.max(0, now - task.stageEnteredAt)
  const transition = {
    record: { type: 'task', id: task.id },
    workflowId: task.workflowId,
    fromStageId: task.stageId,
    toStageId: to.id,
    fromCategory: task.stageCategory,
    toCategory: to.category,
    changedBy: actorId,
    changedAt: now,
    durationMs,
  }
  const activity: ClaimActivity = {
    verb: 'stage.changed',
    actorId,
    data: { fromStageId: task.stageId, toStageId: to.id, durationMs },
    occurredAt: now,
  }
  return { stage: { toStageId: to.id, stageEnteredAt: now, transition }, activity }
}

async function claimWrite(deps: WorkDeps, task: WorkTaskRecord, leaseSeconds: number): Promise<TaskClaimWrite> {
  const now = deps.clock.now()
  const actorId = deps.actor.id
  const leaseExpiresAt = now + leaseSeconds * 1000
  const active = QUEUE_CATEGORIES.includes(task.stageCategory)
    ? firstActive(await deps.repo.loadWorkflow(task.workflowId))
    : undefined
  const move = active === undefined ? undefined : stageMove(task, { to: active, now, actorId })
  const claimed: ClaimActivity = {
    verb: 'task.claimed',
    actorId,
    data: { leaseExpiresAt, ...(task.primaryAssigneeId === null ? {} : { previousHolderId: task.primaryAssigneeId }) },
    occurredAt: now,
  }
  return {
    taskId: task.id,
    expectedUpdatedAt: task.updatedAt,
    claimedAt: now,
    leaseExpiresAt,
    holder: {
      primaryAssigneeId: actorId,
      collaboratorIds: task.collaboratorIds.filter((id) => id !== actorId),
      assignedById: actorId,
    },
    ...(move === undefined ? {} : { stage: move.stage }),
    activities: move === undefined ? [claimed] : [move.activity, claimed],
  }
}

/** Takes an unassigned or lapsed task for the caller under a lease; one winner per version. */
export async function claimTask(deps: WorkDeps, input: unknown): Promise<WorkResult<ClaimedTask>> {
  const parsed = claimTaskSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('claim input is invalid', parsed.error.issues))
  const task = await deps.repo.getTask(asId(parsed.data.taskId))
  if (task === undefined) return fail('NOT_FOUND', NOT_FOUND)
  if (!claimable(task, deps.clock.now())) return fail('CONFLICT', 'task is not available to claim')
  const write = await claimWrite(deps, task, parsed.data.leaseSeconds)
  const saved = await deps.repo.saveTaskClaim(write)
  if (saved === undefined) return fail('CONFLICT', LOST)
  return ok({
    id: task.id,
    title: task.title,
    description: task.description,
    priority: task.priority,
    dueAt: task.dueAt,
    projectId: task.projectId,
    groupId: task.groupId,
    relatedType: task.relatedType,
    relatedId: task.relatedId,
    stageId: write.stage?.toStageId ?? task.stageId,
    updatedAt: saved.updatedAt,
    leaseExpiresAt: write.leaseExpiresAt ?? 0,
  })
}

const holds = (task: WorkTaskRecord, actorId: Id): boolean =>
  task.claimedAt !== undefined && task.claimedAt !== null && task.primaryAssigneeId === actorId

/** Extends the caller's own lease. */
export async function heartbeatTask(
  deps: WorkDeps,
  input: unknown,
): Promise<WorkResult<{ readonly id: Id; readonly updatedAt: number; readonly leaseExpiresAt: number }>> {
  const parsed = claimTaskSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('heartbeat input is invalid', parsed.error.issues))
  const task = await deps.repo.getTask(asId(parsed.data.taskId))
  if (task === undefined) return fail('NOT_FOUND', NOT_FOUND)
  if (!holds(task, deps.actor.id)) return fail('CONFLICT', 'you do not hold this task')
  const leaseExpiresAt = deps.clock.now() + parsed.data.leaseSeconds * 1000
  const saved = await deps.repo.saveTaskClaim({
    taskId: task.id,
    expectedUpdatedAt: task.updatedAt,
    claimedAt: task.claimedAt ?? null,
    leaseExpiresAt,
    activities: [],
  })
  return saved === undefined ? fail('CONFLICT', LOST) : ok({ id: task.id, updatedAt: saved.updatedAt, leaseExpiresAt })
}

function mayRelease(deps: WorkDeps, task: WorkTaskRecord): WorkResult<null> {
  if (task.claimedAt === undefined || task.claimedAt === null) return fail('CONFLICT', 'task is not claimed')
  if (!holds(task, deps.actor.id) && !isManagerUp(deps.actor))
    return fail('FORBIDDEN', 'only the holder or a manager can release this task')
  return ok(null)
}

/** Unassigns the task, clears the lease and returns it to the workflow's default stage. */
export async function releaseTask(
  deps: WorkDeps,
  input: unknown,
): Promise<WorkResult<{ readonly id: Id; readonly stageId: Id; readonly updatedAt: number }>> {
  const parsed = releaseTaskSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('release input is invalid', parsed.error.issues))
  const task = await deps.repo.getTask(asId(parsed.data.taskId))
  if (task === undefined) return fail('NOT_FOUND', NOT_FOUND)
  const allowed = mayRelease(deps, task)
  if (!allowed.ok) return allowed
  const write = releaseWrite(task, {
    workflow: await deps.repo.loadWorkflow(task.workflowId),
    actorId: deps.actor.id,
    now: deps.clock.now(),
    activity: { verb: 'task.released', data: { reason: parsed.data.reason, holderId: task.primaryAssigneeId } },
  })
  const saved = await deps.repo.saveTaskClaim(write)
  if (saved === undefined) return fail('CONFLICT', LOST)
  return ok({ id: task.id, stageId: write.stage?.toStageId ?? task.stageId, updatedAt: saved.updatedAt })
}

const TERMINAL: readonly StageCategory[] = ['done_success', 'done_failure', 'cancelled']

/** Shared by release and the lease sweep: no holder, no lease, back to the default stage unless finished. */
export function releaseWrite(
  task: StagedTask,
  context: {
    readonly workflow: Workflow | undefined
    readonly actorId: Id | null
    readonly now: number
    readonly activity: Pick<ClaimActivity, 'verb' | 'data' | 'sourceKey'>
  },
): TaskClaimWrite {
  const { workflow, actorId, now } = context
  const home = workflow?.stages.find((stage) => stage.id === workflow.defaultStageId)
  const back = home !== undefined && home.id !== task.stageId && !TERMINAL.includes(task.stageCategory)
  const move = back ? stageMove(task, { to: home, now, actorId }) : undefined
  const entry: ClaimActivity = { ...context.activity, actorId, occurredAt: now }
  return {
    taskId: task.id,
    expectedUpdatedAt: task.updatedAt,
    claimedAt: null,
    leaseExpiresAt: null,
    holder: { primaryAssigneeId: null, collaboratorIds: [], assignedById: actorId },
    ...(move === undefined ? {} : { stage: move.stage }),
    activities: move === undefined ? [entry] : [move.activity, entry],
  }
}
