import type { Id } from '@ops/kernel'
import type { StageCategory } from '@ops/platform'
import type { TaskPriority } from '../ports/tasks'

/** Stored as `priorityWeight` so the queue can sort urgent first in the database. */
export const PRIORITY_WEIGHT: Readonly<Record<TaskPriority, number>> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  urgent: 4,
}

/** Unassigned work is claimable only before anyone started it. */
export const QUEUE_CATEGORIES: readonly StageCategory[] = ['backlog', 'open']
/** A lapsed claim may already have moved the task to an active stage. */
export const LAPSED_CATEGORIES: readonly StageCategory[] = ['backlog', 'open', 'active']

export const LEASE_DEFAULT_SECONDS = 1800
export const LEASE_MIN_SECONDS = 60
export const LEASE_MAX_SECONDS = 14_400
const EXCERPT_LENGTH = 280

/** The stored sort weight of a priority. */
export const priorityWeight = (priority: TaskPriority): number => PRIORITY_WEIGHT[priority]

/** The first 280 characters of a description, for queue rows. */
export const excerpt = (text: string | null): string | null =>
  text === null || text === '' ? null : text.slice(0, EXCERPT_LENGTH)

interface Claimable {
  readonly primaryAssigneeId: string | null
  readonly leaseExpiresAt?: number | null
  readonly stageCategory: StageCategory
  readonly ownerOnly: boolean
  readonly blockedReason: string | null
  readonly waitingOnId: string | null
}

const leaseLapsed = (task: Pick<Claimable, 'leaseExpiresAt'>, now: number): boolean =>
  task.leaseExpiresAt !== undefined && task.leaseExpiresAt !== null && task.leaseExpiresAt < now

/** The same eligibility the queue query filters on. */
export function claimable(task: Claimable, now: number): boolean {
  if (task.ownerOnly || task.blockedReason !== null || task.waitingOnId !== null) return false
  if (task.primaryAssigneeId === null) return QUEUE_CATEGORIES.includes(task.stageCategory)
  return leaseLapsed(task, now) && LAPSED_CATEGORIES.includes(task.stageCategory)
}

interface Ordered {
  readonly priority: TaskPriority
  readonly dueAt: number | null
  readonly rank: string
  readonly id: string
}

const dueKey = (dueAt: number | null): number => dueAt ?? Number.POSITIVE_INFINITY

/** Priority first, then due date with no date last, then board rank. */
export function queueOrder(a: Ordered, b: Ordered): number {
  const byPriority = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]
  if (byPriority !== 0) return byPriority
  const byDue = dueKey(a.dueAt) - dueKey(b.dueAt)
  if (byDue !== 0 && !Number.isNaN(byDue)) return byDue
  if (a.rank !== b.rank) return a.rank < b.rank ? -1 : 1
  return a.id < b.id ? -1 : 1
}

/** Entering a success stage ends any queue claim; agents watch for `task.completed`. */
export const completionActivities = (category: StageCategory, actorId: Id, now: number) =>
  category === 'done_success'
    ? { activities: [{ verb: 'task.completed' as const, actorId, data: {}, occurredAt: now }] }
    : {}
