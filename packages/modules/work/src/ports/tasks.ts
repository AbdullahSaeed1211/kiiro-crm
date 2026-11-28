import type { Id, Result } from '@ops/kernel'
import type { StageStore, Workflow } from '@ops/platform'

/** Task priority (spec §10.2). */
export type TaskPriority = 'none' | 'low' | 'medium' | 'high' | 'urgent'

/** A task as the board and timeline read it; times are epoch ms. */
export interface TaskRecord {
  readonly id: Id
  readonly title: string
  readonly workflowId: Id
  readonly stageId: Id
  readonly stageEnteredAt: number
  readonly updatedAt: number
  readonly priority: TaskPriority
  readonly assigneeIds: readonly Id[]
  readonly primaryAssigneeId?: Id | null
  readonly collaboratorIds?: readonly Id[]
  readonly watcherIds?: readonly Id[]
  readonly assignedById?: Id | null
  readonly blockedReason?: string | null
  readonly waitingOnId?: Id | null
  readonly startAt: number | null
  readonly dueAt: number | null
  readonly projectId: Id | null
  readonly relatedType: string | null
  readonly relatedId: Id | null
  // Set while a person or agent holds the task from the queue.
  readonly completedAt?: number | null
  readonly claimedAt?: number | null
  readonly leaseExpiresAt?: number | null
  readonly repeat?: string
}

/** Input of `saveDates`. */
export interface TaskDatesInput {
  readonly id: Id
  readonly startAt: number | null
  readonly dueAt: number | null
  readonly expectedUpdatedAt: number
}

/** Task persistence; the stage methods come from platform `StageStore`. */
export interface TaskRepository extends StageStore {
  /** `UNAVAILABLE` when the tenant has no task workflow. */
  loadTaskWorkflow(): Promise<Result<Workflow>>
  listTasks(): Promise<readonly TaskRecord[]>
  /** Returns `undefined` when the task changed since `expectedUpdatedAt` or does not exist. */
  saveDates(input: TaskDatesInput): Promise<TaskRecord | undefined>
}
