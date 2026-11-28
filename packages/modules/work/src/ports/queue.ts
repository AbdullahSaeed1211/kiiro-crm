import type { Id } from '@ops/kernel'
import type { StageCategory, StageStore, StageTransition } from '@ops/platform'
import type { TaskPriority } from './tasks'

// What the queue asks the store for; stage ids come from the task workflows.
export interface QueueCriteria {
  readonly limit: number
  readonly now: number
  readonly categories: readonly StageCategory[]
  readonly lapsedCategories: readonly StageCategory[]
  readonly projectId?: Id
  readonly groupId?: Id
  readonly minPriorityWeight?: number
}

export interface QueueRow {
  readonly id: Id
  readonly title: string
  readonly priority: TaskPriority
  readonly dueAt: number | null
  readonly projectId: Id | null
  readonly relatedType: string | null
  readonly relatedId: Id | null
  readonly description: string | null
  readonly rank: string
  readonly updatedAt: number
}

export interface QueuePage {
  readonly rows: readonly QueueRow[]
  readonly total: number
}

export interface ClaimActivity {
  readonly verb: 'stage.changed' | 'task.claimed' | 'task.released' | 'task.lease_expired' | 'task.completed'
  readonly actorId: Id | null
  readonly data: Readonly<Record<string, unknown>>
  readonly occurredAt: number
  readonly sourceKey?: string
}

// The cron sweep moves a lapsed task back without a user.
type ClaimTransition = Omit<StageTransition, 'changedBy'> & { readonly changedBy: Id | null }

// One atomic claim-state write: responsibility, lease and an optional stage move.
export interface TaskClaimWrite {
  readonly taskId: Id
  readonly expectedUpdatedAt: number
  readonly claimedAt: number | null
  readonly leaseExpiresAt: number | null
  // Omitted when the responsible people stay as they are.
  readonly holder?: {
    readonly primaryAssigneeId: Id | null
    readonly collaboratorIds: readonly Id[]
    readonly assignedById: Id | null
  }
  readonly stage?: { readonly toStageId: Id; readonly stageEnteredAt: number; readonly transition: ClaimTransition }
  readonly activities: readonly ClaimActivity[]
}

// A claim whose lease ran out, as the sweep reads it without a user.
export interface LapsedLease {
  readonly id: Id
  readonly workflowId: Id
  readonly stageId: Id
  readonly stageEnteredAt: number
  readonly updatedAt: number
  readonly leaseExpiresAt: number
  readonly primaryAssigneeId: Id | null
}

// Completion with its optional note and time entry: written together or not at all.
export interface TaskCompletionWrite {
  readonly taskId: Id
  readonly expectedUpdatedAt: number
  readonly actorId: Id
  readonly completedAt: number
  readonly stage: { readonly toStageId: Id; readonly stageEnteredAt: number; readonly transition: StageTransition }
  readonly note?: { readonly id: Id; readonly body: string }
  readonly time?: { readonly id: Id; readonly minutes: number; readonly day: number }
  readonly activities: readonly ClaimActivity[]
}

// The caller's latest completion of a task: who completed it and what it wrote.
export interface TaskCompletionRecord {
  readonly actorId: Id | null
  readonly completedAt: number
  readonly noteId: Id | null
  readonly noteBody: string | null
  readonly timeId: Id | null
}

export interface TaskQueueStore {
  findQueue(criteria: QueueCriteria): Promise<QueuePage>
  // New version on success; undefined when the task changed meanwhile.
  saveTaskClaim(write: TaskClaimWrite): Promise<{ readonly updatedAt: number } | undefined>
  // New version on success; undefined when the task changed meanwhile and nothing was written.
  saveTaskCompletion(write: TaskCompletionWrite): Promise<{ readonly updatedAt: number } | undefined>
  // The latest `task.completed` entry of a task; undefined when there is none.
  lastCompletion(taskId: Id): Promise<TaskCompletionRecord | undefined>
}

export interface LeaseSweepStore {
  listLapsedLeases(now: number, limit: number): Promise<readonly LapsedLease[]>
  loadWorkflow: StageStore['loadWorkflow']
  saveTaskClaim: TaskQueueStore['saveTaskClaim']
}
