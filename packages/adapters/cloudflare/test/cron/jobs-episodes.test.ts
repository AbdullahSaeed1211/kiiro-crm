import { asId } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import type { CronWindow } from '../../src/cron/cron-job'
import { createOverdueJob, createStalledJob, type JobSources, type JobTarget } from '../../src/cron/jobs'
import { InMemoryNotificationStore } from './in-memory-notification-store'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NEW_YORK_09 = Date.UTC(2026, 8, 14, 13, 0)

const windowOnDay = (day: number): CronWindow => ({
  start: NEW_YORK_09 + day * DAY - 15 * 60_000,
  end: NEW_YORK_09 + day * DAY,
})

function depsFor(source: Partial<JobSources>, notifications: InMemoryNotificationStore) {
  const none = () => Promise.resolve([])
  const full: JobSources = {
    listExpiredInvitations: none,
    expireInvitation: () => Promise.resolve(),
    listOverdue: none,
    listDigests: none,
    listStalled: none,
    deleteRejected: () => Promise.resolve(0),
    ...source,
  }
  return { source: full, notifications, timeZone: 'America/New_York' }
}

describe('episode notifications', () => {
  it('notifies an overdue task once across days, and again only for a new due date or a new assignee', async () => {
    const notifications = new InMemoryNotificationStore()
    let current: JobTarget = {
      record: { type: 'task', id: asId('late') },
      title: 'Report',
      updatedAt: 1,
      dueAt: Date.UTC(2026, 8, 10),
      assigneeIds: [asId('staff')],
    }
    const job = createOverdueJob(depsFor({ listOverdue: () => Promise.resolve([current]) }, notifications))
    for (let day = 0; day < 5; day += 1) await job.run(windowOnDay(day))
    expect(notifications.rows.size).toBe(1)
    current = { ...current, assigneeIds: [asId('staff'), asId('lee')] }
    await job.run(windowOnDay(6))
    expect(notifications.rows.size).toBe(2)
    current = { ...current, dueAt: Date.UTC(2026, 8, 12) }
    await job.run(windowOnDay(7))
    expect(notifications.rows.size).toBe(4)
  })

  it('notifies a stalled record once until it is edited', async () => {
    const notifications = new InMemoryNotificationStore()
    let updatedAt = 5
    const listStalled = () =>
      Promise.resolve([
        { record: { type: 'lead', id: asId('lead-1') }, title: 'Lead', ownerId: asId('owner'), updatedAt },
      ])
    const job = createStalledJob(depsFor({ listStalled }, notifications))
    for (let day = 0; day < 3; day += 1) await job.run(windowOnDay(day))
    expect(notifications.rows.size).toBe(1)
    updatedAt = 9
    await job.run(windowOnDay(4))
    expect(notifications.rows.size).toBe(2)
  })
})
