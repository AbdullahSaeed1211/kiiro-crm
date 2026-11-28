/* eslint-disable complexity -- timezone and cursor helpers encode state-machine edge cases. */
import type { Id } from '@ops/kernel'
import { overdueDedupeKey, stalledDedupeKey, type NotificationStore } from '@ops/platform'
import type { CronWindow, JobBatch, JobCursor, JobRunStore, JobTarget } from './cron-job'
import { localDateFormatter } from './local-date'

interface JobStateDeps {
  readonly notifications: NotificationStore
  readonly runs?: JobRunStore
  readonly limit?: number
}

export const JOB_LIMIT = 200
export const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS

function jobWindow(job: string, window: CronWindow): string {
  return `${job}:${String(window.start)}`
}

export function localDate(timeZone: string, ms: number): string {
  return localDateFormatter(timeZone)(ms)
}

function localParts(timeZone: string, ms: number): { readonly date: string; readonly minutes: number } {
  const parts = new Map(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(ms)
      .map((part) => [part.type, part.value]),
  )
  const date = `${parts.get('year') ?? ''}-${parts.get('month') ?? ''}-${parts.get('day') ?? ''}`
  const hour = Number(parts.get('hour') ?? 0)
  const minute = Number(parts.get('minute') ?? 0)
  return { date, minutes: hour * 60 + minute }
}

export function localMinutes(timeZone: string, ms: number): number {
  return localParts(timeZone, ms).minutes
}

/** Finds tenant-local midnight, including DST transitions. */
export function startOfLocalDay(timeZone: string, ms: number): number {
  const date = localDate(timeZone, ms)
  const [year, month, day] = date.split('-').map(Number)
  const dayMs = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)
  let candidate = dayMs
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = localParts(timeZone, candidate)
    const [actualYear, actualMonth, actualDay] = actual.date.split('-').map(Number)
    const rendered = Date.UTC(
      actualYear ?? 1970,
      (actualMonth ?? 1) - 1,
      actualDay ?? 1,
      Math.floor(actual.minutes / 60),
      actual.minutes % 60,
    )
    const delta = dayMs - rendered
    if (delta === 0) return candidate
    candidate += delta
  }
  return candidate
}

export function firstRunAfterNine(timeZone: string, window: CronWindow): boolean {
  const before = localParts(timeZone, window.start)
  const after = localParts(timeZone, window.end)
  return before.date === after.date && before.minutes < 9 * 60 && after.minutes >= 9 * 60
}

export function localDateChanged(timeZone: string, window: CronWindow): boolean {
  return localParts(timeZone, window.start).date !== localParts(timeZone, window.end).date
}

export function asBatch<T>(value: readonly T[] | JobBatch<T> | undefined): JobBatch<T> {
  if (value === undefined) return { rows: [] }
  if (typeof value === 'object' && 'rows' in value) return value
  return { rows: [...value] }
}

function cursorOf(row: unknown): JobCursor {
  if (typeof row !== 'object' || row === null) return { id: '', updatedAt: 0 }
  const value = row as Record<string, unknown>
  const record = value['record']
  let id = typeof value['id'] === 'string' ? value['id'] : ''
  if (id === '' && typeof record === 'object' && record !== null && 'id' in record && typeof record.id === 'string')
    id = record.id
  let updatedAt = 0
  if (typeof value['updatedAt'] === 'number') updatedAt = value['updatedAt']
  else if (typeof value['expiresAt'] === 'number') updatedAt = value['expiresAt']
  return { id, updatedAt }
}

export async function claim(deps: JobStateDeps, name: string, window: CronWindow): Promise<boolean> {
  return deps.runs === undefined || (await deps.runs.claim(name, jobWindow(name, window)))
}

export async function cursorOfJob(deps: JobStateDeps, name: string): Promise<JobCursor | undefined> {
  return deps.runs?.getCursor?.(name)
}

export async function saveCursor(input: {
  readonly deps: JobStateDeps
  readonly name: string
  readonly rows: readonly unknown[]
  readonly next?: JobCursor | undefined
}): Promise<void> {
  if (input.deps.runs?.saveCursor === undefined) return
  const limit = input.deps.limit ?? JOB_LIMIT
  const cursor = input.rows.length >= limit ? (input.next ?? cursorOf(input.rows[input.rows.length - 1])) : undefined
  await input.deps.runs.saveCursor(input.name, cursor)
}

export async function notificationCount(input: {
  readonly targets: readonly JobTarget[]
  readonly type: 'overdue' | 'digest' | 'stalled'
  readonly date: string
  readonly notifications: NotificationStore
  readonly digestMinutes?: number
  /** Tenant time zone; with it an overdue notice names the day the task was due. */
  readonly timeZone?: string
}): Promise<{ readonly created: number; readonly skipped: number }> {
  let created = 0
  let attempted = 0
  for (const target of input.targets) {
    if (!digestIsDue(input, target)) continue
    const recipients = target.assigneeIds ?? recipientsOf(target)
    for (const userId of recipients) {
      attempted += 1
      const dedupeKey = dedupeKeyOf({ ...input, target, userId })
      const result = await input.notifications.insertIfAbsent({
        userId,
        type: input.type,
        dedupeKey,
        record: target.record,
        data: notificationData(input, target),
      })
      if (result === 'created') created += 1
    }
  }
  return { created, skipped: attempted - created }
}

/** The notice's data; overdue and stalled notices carry the episode marker the sweep compares against the record. */
function notificationData(
  input: { readonly type: string; readonly timeZone?: string },
  target: JobTarget,
): Record<string, unknown> {
  const { dueAt, updatedAt } = target
  if (input.type === 'stalled' && updatedAt !== undefined) return { title: target.title, updatedAt }
  if (input.type !== 'overdue' || dueAt === undefined) return { title: target.title }
  const message = input.timeZone === undefined ? {} : { message: `${target.title} · ${dueDay(dueAt)}` }
  return { title: target.title, dueAt, ...message }
}

const dueDay = (dueAt: number): string => new Date(dueAt).toISOString().slice(0, 10)

function recipientsOf(target: JobTarget): readonly Id[] {
  return target.ownerId === undefined ? [] : [target.ownerId]
}

/** Overdue and stalled keys name the episode, so an unchanged condition notifies once; other keys name the day. */
function dedupeKeyOf(input: {
  readonly target: JobTarget
  readonly type: string
  readonly date: string
  readonly userId: Id
}): string {
  const { target, type, date, userId } = input
  if (type === 'digest') return `${userId}:digest:${date}`
  const { record, dueAt, updatedAt } = target
  if (type === 'overdue' && dueAt !== undefined) return overdueDedupeKey({ record, dueAt, userId })
  if (type === 'stalled' && updatedAt !== undefined) return stalledDedupeKey({ record, updatedAt, userId })
  return `${record.type}:${record.id}:${type}:${date}:${userId}`
}

function digestIsDue(
  input: { readonly type: 'overdue' | 'digest' | 'stalled'; readonly digestMinutes?: number },
  target: JobTarget,
): boolean {
  if (input.type !== 'digest' || target.digestLocalTime === undefined || input.digestMinutes === undefined) return true
  return digestMinutes(target.digestLocalTime) <= input.digestMinutes
}

function digestMinutes(value: string): number {
  const [hour, minute] = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value.split(':').map(Number) : [0, 0]
  return (hour ?? 0) * 60 + (minute ?? 0)
}
