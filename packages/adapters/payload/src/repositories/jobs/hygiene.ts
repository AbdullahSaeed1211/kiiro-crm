import { ABANDONED_RUN_ERROR, SYSTEM_NOTIFICATION_TYPES } from '@ops/platform'
import type { CollectionSlug, Payload, Where } from 'payload'
import { COLLECTIONS } from '../../contracts/names'
import { fieldOf, textOf } from '../documents'
import { ID_CHUNK, markRead } from './notification-resolve'

const PAGE = 200
const MAX_PAGES = 25
const iso = (ms: number): string => new Date(ms).toISOString()

/** Whether a pass only counts what it would change. */
export interface Mode {
  readonly apply: boolean
  /** Pages of rows one pass may change; a scheduled run stays bounded and the next run continues. */
  readonly maxPages?: number
}

async function idsOf(payload: Payload, collection: CollectionSlug, where: Where): Promise<string[]> {
  const page = await payload.find({
    collection,
    where,
    limit: PAGE,
    depth: 0,
    select: {},
    overrideAccess: true,
  })
  return page.docs.map((doc) => String(fieldOf(doc, 'id')))
}

const countOf = async (payload: Payload, collection: CollectionSlug, where: Where): Promise<number> =>
  (await payload.count({ collection, where, overrideAccess: true })).totalDocs

/** Applies `change` to the ids matching `where`, a page at a time; changed rows leave the match set. Returns the rows changed. */
async function drain(
  payload: Payload,
  input: { readonly collection: CollectionSlug; readonly where: Where; readonly maxPages: number | undefined },
  change: (ids: readonly string[]) => Promise<void>,
): Promise<number> {
  let changed = 0
  for (let pageNo = 0; pageNo < (input.maxPages ?? MAX_PAGES); pageNo += 1) {
    const ids = await idsOf(payload, input.collection, input.where)
    await change(ids)
    changed += ids.length
    if (ids.length < PAGE) break
  }
  return changed
}

export const deleteIds = async (
  payload: Payload,
  collection: CollectionSlug,
  ids: readonly string[],
): Promise<void> => {
  for (let at = 0; at < ids.length; at += ID_CHUNK)
    await payload.db.deleteMany({ collection, where: { id: { in: ids.slice(at, at + ID_CHUNK) } } })
}

/** Marks `running` runs that started before the cutoff as failed: the invocation that claimed them is gone. */
export async function failAbandonedRuns(
  payload: Payload,
  input: Mode & { readonly startedBefore: number },
): Promise<number> {
  const where: Where = {
    and: [{ status: { equals: 'running' } }, { createdAt: { less_than: iso(input.startedBefore) } }],
  }
  if (!input.apply) return countOf(payload, COLLECTIONS.jobRuns, where)
  const fail = async (ids: readonly string[]): Promise<void> => {
    for (let at = 0; at < ids.length; at += ID_CHUNK) {
      await payload.db.updateMany({
        collection: COLLECTIONS.jobRuns,
        data: { status: 'failed', error: ABANDONED_RUN_ERROR },
        where: { id: { in: ids.slice(at, at + ID_CHUNK) } },
      })
    }
  }
  return drain(payload, { collection: COLLECTIONS.jobRuns, where, maxPages: input.maxPages }, fail)
}

async function jobsWithOldRuns(payload: Payload, old: Where): Promise<Set<string>> {
  const jobs = new Set<string>()
  for (let page = 1; ; page += 1) {
    const found = await payload.find({
      collection: COLLECTIONS.jobRuns,
      where: old,
      limit: 1000,
      page,
      depth: 0,
      select: { job: true },
      overrideAccess: true,
    })
    for (const doc of found.docs) jobs.add(textOf(doc, 'job') ?? '')
    if (!found.hasNextPage) return jobs
  }
}

async function newestRun(payload: Payload, job: string, status: string | undefined): Promise<string[]> {
  const clauses: Where[] = [{ job: { equals: job } }, ...(status === undefined ? [] : [{ status: { equals: status } }])]
  const newest = await payload.find({
    collection: COLLECTIONS.jobRuns,
    where: { and: clauses },
    sort: '-windowStart',
    limit: 1,
    depth: 0,
    select: {},
    overrideAccess: true,
  })
  return newest.docs.map((doc) => String(fieldOf(doc, 'id')))
}

/** The newest row of each job that has finished rows older than the cutoff, and its newest completed one (the cursor source). */
async function newestPerJob(payload: Payload, before: number): Promise<string[]> {
  const old: Where = { and: [{ status: { not_equals: 'running' } }, { createdAt: { less_than: iso(before) } }] }
  const keep: string[] = []
  for (const job of await jobsWithOldRuns(payload, old)) {
    keep.push(...(await newestRun(payload, job, undefined)), ...(await newestRun(payload, job, 'completed')))
  }
  return keep
}

/** Deletes finished runs older than the cutoff, always keeping the newest row of each job. */
export async function pruneRuns(payload: Payload, input: Mode & { readonly before: number }): Promise<number> {
  const keep = await newestPerJob(payload, input.before)
  const where: Where = {
    and: [
      { status: { not_equals: 'running' } },
      { createdAt: { less_than: iso(input.before) } },
      ...(keep.length === 0 ? [] : [{ id: { not_in: keep } }]),
    ],
  }
  const count = await countOf(payload, COLLECTIONS.jobRuns, where)
  if (input.apply && count > 0)
    await drain(payload, { collection: COLLECTIONS.jobRuns, where, maxPages: input.maxPages }, (ids) =>
      deleteIds(payload, COLLECTIONS.jobRuns, ids),
    )
  return count
}

/** Deletes old read system notifications and marks old unread ones read; notifications addressed by a person are never touched. */
export async function pruneNotifications(
  payload: Payload,
  input: Mode & { readonly now: number; readonly readBefore: number; readonly unreadBefore: number },
): Promise<{ readonly deleted: number; readonly retired: number }> {
  const system = { type: { in: [...SYSTEM_NOTIFICATION_TYPES] } }
  const readOld: Where = {
    and: [system, { readAt: { exists: true } }, { createdAt: { less_than: iso(input.readBefore) } }],
  }
  const unreadOld: Where = {
    and: [system, { readAt: { exists: false } }, { createdAt: { less_than: iso(input.unreadBefore) } }],
  }
  const deleted = await countOf(payload, COLLECTIONS.notifications, readOld)
  const retired = await countOf(payload, COLLECTIONS.notifications, unreadOld)
  if (!input.apply) return { deleted, retired }
  // Retire first: a row that turns read here is deleted only when it is also past the read cutoff.
  const retire = (ids: readonly string[]): Promise<void> => markRead(payload, ids, input.now)
  await drain(payload, { collection: COLLECTIONS.notifications, where: unreadOld, maxPages: input.maxPages }, retire)
  if (deleted > 0)
    await drain(payload, { collection: COLLECTIONS.notifications, where: readOld, maxPages: input.maxPages }, (ids) =>
      deleteIds(payload, COLLECTIONS.notifications, ids),
    )
  return { deleted, retired }
}
