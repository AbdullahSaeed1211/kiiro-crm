import { ok } from '@ops/kernel'
import { RETENTION } from '@ops/platform'
import type { CronJob } from './cron-job'
import { localDate, localDateChanged, startOfLocalDay } from './job-support'

/** Housekeeping reads and writes, supplied by the composition root. */
export interface HygieneSource {
  /** Marks read each unread overdue, due soon or stalled notification whose condition has ended; returns rows examined and marked. */
  resolveEnded(input: {
    readonly today: number
    readonly staleBefore: number
    readonly now: number
  }): Promise<{ readonly scanned: number; readonly resolved: number }>
  /** Marks `running` job runs that started before the cutoff as failed (abandoned). */
  failAbandonedRuns(startedBefore: number): Promise<number>
  /** Deletes old read notifications and marks old unread system notifications read. */
  pruneNotifications(input: {
    readonly readBefore: number
    readonly unreadBefore: number
  }): Promise<{ readonly deleted: number; readonly retired: number }>
  /** Deletes finished job runs older than the cutoff, keeping the newest row of each job. */
  pruneRuns(finishedBefore: number): Promise<number>
}

/** Ends notifications whose task or record moved on, and fails runs a crashed invocation left `running`; runs every window. */
export function createNotificationSweepJob(source: HygieneSource, timeZone: string): CronJob {
  return {
    name: 'notifications.sweep',
    run: async (window) => {
      // Due dates store the calendar date at UTC midnight, as the overdue job reads them.
      const today = Date.parse(`${localDate(timeZone, window.end)}T00:00:00.000Z`)
      const staleBefore = startOfLocalDay(timeZone, window.end)
      const { scanned, resolved } = await source.resolveEnded({ today, staleBefore, now: window.end })
      const abandoned = await source.failAbandonedRuns(window.end - RETENTION.abandonedRunMs)
      return ok({ processed: scanned + abandoned, created: 0, skipped: scanned - resolved })
    },
  }
}

/** Applies the retention rules once per local day. */
export function createRetentionJob(source: HygieneSource, timeZone: string): CronJob {
  return {
    name: 'retention.prune',
    isDue: (window) => localDateChanged(timeZone, window),
    run: async (window) => {
      const { deleted, retired } = await source.pruneNotifications({
        readBefore: window.end - RETENTION.readNotificationMs,
        unreadBefore: window.end - RETENTION.unreadSystemNotificationMs,
      })
      const runs = await source.pruneRuns(window.end - RETENTION.finishedRunMs)
      return ok({ processed: deleted + retired + runs, created: 0, skipped: 0 })
    },
  }
}
