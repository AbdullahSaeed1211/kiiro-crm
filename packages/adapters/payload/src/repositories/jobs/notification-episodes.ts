import { asId } from '@ops/kernel'
import { overdueDedupeKey, stalledDedupeKey } from '@ops/platform'
import type { Payload } from 'payload'
import { COLLECTIONS, RECORD_TYPES } from '../../contracts/names'
import { fieldOf, msOf, type Doc } from '../documents'
import { deleteIds } from './hygiene'
import { hasEnded, loadRecords, toRow, type Context, type ResolveInput, type Row } from './notification-resolve'
import { terminalStages, target } from './job-targets'

const PAGE = 200
const EPISODE_TYPES = ['overdue', 'stalled']

interface Entry {
  readonly row: Row
  readonly createdAt: number
  /** True when the notification already carries its episode marker. */
  readonly marked: boolean
}

async function listEntries(payload: Payload): Promise<Entry[]> {
  const entries: Entry[] = []
  let afterId: string | undefined
  for (;;) {
    const page = await payload.find({
      collection: COLLECTIONS.notifications,
      where: {
        and: [{ type: { in: EPISODE_TYPES } }, ...(afterId === undefined ? [] : [{ id: { greater_than: afterId } }])],
      },
      sort: 'id',
      limit: PAGE,
      depth: 0,
      overrideAccess: true,
    })
    for (const doc of page.docs) entries.push(toEntry(doc))
    afterId = entries[entries.length - 1]?.row.id
    if (page.docs.length < PAGE) return entries
  }
}

function toEntry(doc: Doc): Entry {
  const row = toRow(doc)
  const marked = typeof row.data['dueAt'] === 'number' || typeof row.data['updatedAt'] === 'number'
  return { row, createdAt: msOf(fieldOf(doc, 'createdAt')) ?? 0, marked }
}

function groupBy(entries: readonly Entry[]): Map<string, Entry[]> {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) groups.set(groupKey(entry), [...(groups.get(groupKey(entry)) ?? []), entry])
  return groups
}

const groupKey = ({ row }: Entry): string => `${row.userId}|${row.type}|${row.recordType ?? ''}|${row.recordId ?? ''}`

const rank = (entry: Entry): number => Number(entry.marked) * Number.MAX_SAFE_INTEGER + entry.createdAt

/** The row that stays: one already marked with its episode, else the newest. */
function survivor(group: readonly Entry[]): Entry {
  return group.reduce((best, entry) => (rank(entry) > rank(best) ? entry : best))
}

function episodeUpdate(row: Row, doc: Doc): { dedupeKey: string; data: Record<string, unknown> } | undefined {
  const [current] = target(doc, row.recordType ?? '')
  const marker = row.type === 'overdue' ? 'dueAt' : 'updatedAt'
  const value = current?.[marker]
  if (value === undefined) return undefined
  const record = { type: row.recordType ?? '', id: asId(row.recordId ?? '') }
  const userId = asId(row.userId)
  const dedupeKey =
    marker === 'dueAt'
      ? overdueDedupeKey({ record, dueAt: value, userId })
      : stalledDedupeKey({ record, updatedAt: value, userId })
  return { dedupeKey, data: { ...row.data, [marker]: value } }
}

/** Gives each surviving legacy row of a still-active episode its episode key, so the scheduled job does not notify it again. */
async function rekey(
  payload: Payload,
  input: { readonly survivors: readonly Entry[]; readonly context: Context; readonly apply: boolean },
): Promise<number> {
  const legacy = input.survivors.filter((entry) => !entry.marked).map((entry) => entry.row)
  const records = await loadRecords(payload, legacy)
  let rekeyed = 0
  for (const row of legacy) {
    const doc = records.get(`${row.recordType ?? ''}:${row.recordId ?? ''}`)
    if (doc === undefined || hasEnded(row, doc, input.context)) continue
    const update = episodeUpdate(row, doc)
    if (update === undefined) continue
    rekeyed += 1
    if (input.apply)
      await payload.update({
        collection: COLLECTIONS.notifications,
        id: row.id,
        data: update,
        overrideAccess: true,
        depth: 0,
      })
  }
  return rekeyed
}

/**
 * Collapses the per-day overdue and stalled notifications an earlier version created: one row stays per person, record
 * and kind, the rest are deleted, and a survivor of a still-active episode takes the episode key.
 * @returns the duplicates found (and deleted when `apply`), the survivors rekeyed, and the duplicate ids.
 */
export async function collapseEpisodes(
  payload: Payload,
  input: ResolveInput & { readonly apply: boolean },
): Promise<{ readonly duplicates: number; readonly rekeyed: number; readonly ids: ReadonlySet<string> }> {
  const groups = groupBy(await listEntries(payload))
  const survivors = [...groups.values()].map(survivor)
  const kept = new Set(survivors)
  const ids = new Set(
    [...groups.values()].flatMap((group) => group.filter((entry) => !kept.has(entry)).map(({ row }) => row.id)),
  )
  if (input.apply) await deleteIds(payload, COLLECTIONS.notifications, [...ids])
  const terminals = await terminalStages(payload, [
    RECORD_TYPES.tasks,
    RECORD_TYPES.leads,
    RECORD_TYPES.deals,
    RECORD_TYPES.projects,
  ])
  const rekeyed = await rekey(payload, { survivors, context: { input, terminals }, apply: input.apply })
  return { duplicates: ids.size, rekeyed, ids }
}
