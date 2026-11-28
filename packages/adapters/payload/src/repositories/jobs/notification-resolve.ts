import { RESOLVABLE_NOTIFICATION_TYPES } from '@ops/platform'
import type { CollectionSlug, Payload, Where } from 'payload'
import { COLLECTIONS, RECORD_TYPES, STALE_TRACKABLE_COLLECTIONS } from '../../contracts/names'
import { fieldOf, textOf, type Doc } from '../documents'
import { isOpenStage, target, terminalStages, type JobTarget } from './job-targets'

/** Ids per query; D1 allows at most 100 bound values in one statement. */
export const ID_CHUNK = 50
const PAGE = 200
const MAX_PAGES = 25

/** The clock inputs of a resolution pass. */
export interface ResolveInput {
  /** Start of the tenant-local day, as UTC midnight of that date; a task due before it is overdue. */
  readonly today: number
  /** A record last edited before this is stalled. */
  readonly stalledBefore: number
  readonly now: number
}

export interface Row {
  readonly id: string
  readonly userId: string
  readonly type: string
  readonly recordType: string | undefined
  readonly recordId: string | undefined
  readonly data: Readonly<Record<string, unknown>>
}

const RECORD_COLLECTIONS = new Map<string, CollectionSlug>([
  [RECORD_TYPES.tasks, COLLECTIONS.tasks],
  ...STALE_TRACKABLE_COLLECTIONS.map(([type, collection]) => [type, collection] as const),
])

function userOf(value: unknown): string {
  if (typeof value === 'object' && value !== null) return textOf(value, 'id') ?? ''
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

export function toRow(doc: Doc): Row {
  const data = fieldOf(doc, 'data')
  return {
    id: String(fieldOf(doc, 'id')),
    userId: userOf(fieldOf(doc, 'user')),
    type: textOf(doc, 'type') ?? '',
    recordType: textOf(doc, 'recordType'),
    recordId: textOf(doc, 'recordId'),
    data: typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
  }
}

function idsByType(rows: readonly Row[]): Map<string, string[]> {
  const ids = new Map<string, Set<string>>()
  for (const { recordType, recordId } of rows) {
    if (recordType === undefined || recordId === undefined || !RECORD_COLLECTIONS.has(recordType)) continue
    ids.set(recordType, (ids.get(recordType) ?? new Set()).add(recordId))
  }
  return new Map([...ids].map(([type, set]) => [type, [...set]]))
}

async function loadChunk(payload: Payload, collection: CollectionSlug, chunk: readonly string[]): Promise<Doc[]> {
  const page = await payload.find({
    collection,
    where: { id: { in: [...chunk] } },
    limit: chunk.length,
    depth: 0,
    overrideAccess: true,
  })
  return page.docs
}

/** The records the rows point at, keyed `type:id`; archived and deleted records are absent. */
export async function loadRecords(payload: Payload, rows: readonly Row[]): Promise<Map<string, Doc>> {
  const found = new Map<string, Doc>()
  for (const [type, all] of idsByType(rows)) {
    const collection = RECORD_COLLECTIONS.get(type)
    if (collection === undefined) continue
    for (let at = 0; at < all.length; at += ID_CHUNK) {
      for (const doc of await loadChunk(payload, collection, all.slice(at, at + ID_CHUNK)))
        found.set(`${type}:${String(fieldOf(doc, 'id'))}`, doc)
    }
  }
  return found
}

export interface Context {
  readonly input: ResolveInput
  readonly terminals: ReadonlyMap<string, ReadonlySet<string>>
}

type Current = Pick<JobTarget, 'dueAt' | 'updatedAt'>

// A marker stored on the notification names its episode; a different value on the record is a new episode.
const moved = (marker: unknown, current: number | undefined): boolean =>
  typeof marker === 'number' && marker !== current

const ENDED_BY: Readonly<Record<string, (row: Row, now: Current, input: ResolveInput) => boolean>> = {
  overdue: (row, { dueAt }, input) => dueAt === undefined || dueAt >= input.today || moved(row.data['dueAt'], dueAt),
  stalled: (row, { updatedAt }, input) =>
    updatedAt === undefined || updatedAt >= input.stalledBefore || moved(row.data['updatedAt'], updatedAt),
  due_soon: (row, { dueAt }) => dueAt === undefined || moved(row.data['dueAt'], dueAt),
}

const recipientsOf = (current: JobTarget): readonly string[] =>
  current.assigneeIds ?? (current.ownerId === undefined ? [] : [current.ownerId])

/** Whether the record behind a row still holds its condition for that person; a missing record has ended it. */
function endedByRecord(row: Row, doc: Doc | undefined, context: Context): boolean {
  if (doc === undefined || row.recordType === undefined) return true
  const [current] = target(doc, row.recordType)
  if (current === undefined || !isOpenStage(doc, context.terminals.get(row.recordType))) return true
  if (!recipientsOf(current).some((id) => id === row.userId)) return true
  return ENDED_BY[row.type]?.(row, current, context.input) ?? false
}

/** True when the condition behind an unread notification has ended. */
export function hasEnded(row: Row, doc: Doc | undefined, context: Context): boolean {
  const dueAt = row.data['dueAt']
  // A due-soon notice on any record type ends once its due time passes; overdue then takes over for tasks.
  if (row.type === 'due_soon' && typeof dueAt === 'number' && dueAt < context.input.now) return true
  if (row.type === 'due_soon' && row.recordType !== RECORD_TYPES.tasks) return false
  if (row.recordType === undefined || row.recordId === undefined) return false
  return endedByRecord(row, doc, context)
}

/** Marks the notifications read; the system write sets only `readAt`. */
export async function markRead(payload: Payload, ids: readonly string[], at: number): Promise<void> {
  for (let start = 0; start < ids.length; start += ID_CHUNK) {
    await payload.db.updateMany({
      collection: COLLECTIONS.notifications,
      data: { readAt: at },
      where: { id: { in: ids.slice(start, start + ID_CHUNK) } },
    })
  }
}

async function unreadPage(payload: Payload, afterId: string | undefined): Promise<Row[]> {
  const where: Where = {
    and: [
      { type: { in: [...RESOLVABLE_NOTIFICATION_TYPES] } },
      { readAt: { exists: false } },
      ...(afterId === undefined ? [] : [{ id: { greater_than: afterId } }]),
    ],
  }
  const page = await payload.find({
    collection: COLLECTIONS.notifications,
    where,
    sort: 'id',
    limit: PAGE,
    depth: 0,
    overrideAccess: true,
  })
  return page.docs.map(toRow)
}

/**
 * Walks the unread overdue, due soon and stalled notifications by id and finds the ones whose condition has ended.
 * With `apply` it marks them read page by page. Stops after a bounded number of pages so one run stays within limits.
 */
export async function resolveEnded(
  payload: Payload,
  input: ResolveInput & { readonly apply: boolean; readonly maxPages?: number; readonly exclude?: ReadonlySet<string> },
): Promise<{ readonly scanned: number; readonly resolved: number }> {
  const terminals = await terminalStages(payload, [...RECORD_COLLECTIONS.keys()])
  const context: Context = { input, terminals }
  let afterId: string | undefined
  const total = { scanned: 0, resolved: 0 }
  for (let pageNo = 0; pageNo < (input.maxPages ?? MAX_PAGES); pageNo += 1) {
    const rows = await unreadPage(payload, afterId)
    const records = await loadRecords(payload, rows)
    const key = (row: Row): string => `${row.recordType ?? ''}:${row.recordId ?? ''}`
    const ended = rows
      .filter((row) => input.exclude?.has(row.id) !== true && hasEnded(row, records.get(key(row)), context))
      .map((row) => row.id)
    if (input.apply) await markRead(payload, ended, input.now)
    total.scanned += rows.length
    total.resolved += ended.length
    afterId = rows[rows.length - 1]?.id
    if (rows.length < PAGE) break
  }
  return total
}
