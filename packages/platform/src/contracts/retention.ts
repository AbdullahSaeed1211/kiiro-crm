import type { NotificationType } from './notifications'

const DAY_MS = 24 * 60 * 60 * 1000

/** Notification kinds a scheduled job creates; only these are retired automatically, never the ones addressed by a person. */
export const SYSTEM_NOTIFICATION_TYPES: readonly NotificationType[] = ['overdue', 'due_soon', 'stalled', 'digest']

/** Notification kinds whose condition can end, so the sweep marks them read when it does. */
export const RESOLVABLE_NOTIFICATION_TYPES: readonly NotificationType[] = ['overdue', 'due_soon', 'stalled']

/** How long housekeeping keeps notifications and scheduled-job runs. */
export const RETENTION = {
  /** A read notification older than this is deleted. */
  readNotificationMs: 60 * DAY_MS,
  /** An unread system notification older than this is marked read. */
  unreadSystemNotificationMs: 30 * DAY_MS,
  /** A job run still `running` after this long is marked `failed` as abandoned. */
  abandonedRunMs: 60 * 60 * 1000,
  /** A finished job run older than this is deleted, except the newest one of each job. */
  finishedRunMs: 14 * DAY_MS,
} as const

/** The failure text of a run the sweep gave up on. */
export const ABANDONED_RUN_ERROR = 'abandoned'
