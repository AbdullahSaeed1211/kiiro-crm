import type { Payload, Where } from 'payload'
import { COLLECTIONS } from '../../contracts/names'
import type { JobCursor } from './cursor'
import { cursor } from './cursor'

export interface JobRunStore {
  claim(job: string, window: string): Promise<boolean>
  getCursor(job: string): Promise<JobCursor | undefined>
  saveCursor(job: string, cursor: JobCursor | undefined): Promise<void>
  finish(job: string, window: { readonly start: number; readonly end: number }, result: JobRunResult): Promise<void>
}

/** How a claimed run ended: counters for a completed run, the error text for a failed one. */
type JobRunResult =
  | {
      readonly status: 'completed'
      readonly processed: number
      readonly created: number
      readonly skipped: number
      readonly durationMs: number
    }
  | { readonly status: 'failed'; readonly error: string; readonly durationMs: number }

// A run's row is keyed by its window start, except jobs that key on the window end, so both ends belong to the window.
async function finishRun(payload: Payload, at: { job: string; start: number; end: number }, result: JobRunResult) {
  const where: Where = {
    and: [
      { job: { equals: at.job } },
      { status: { equals: 'running' } },
      { windowStart: { greater_than_equal: at.start } },
      { windowStart: { less_than_equal: at.end } },
    ],
  }
  await payload.update({ collection: COLLECTIONS.jobRuns, where, data: result, overrideAccess: true, depth: 0 })
}

async function claimJob(payload: Payload, job: string, window: string): Promise<boolean> {
  const windowStart = Number(window.slice(window.lastIndexOf(':') + 1))
  const where: Where = { and: [{ job: { equals: job } }, { windowStart: { equals: windowStart } }] }
  const found = await payload.find({
    collection: COLLECTIONS.jobRuns,
    where,
    limit: 1,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  if (found.docs.length > 0) return false
  try {
    await payload.create({
      collection: COLLECTIONS.jobRuns,
      data: { job, windowStart, status: 'running' },
      overrideAccess: true,
    })
    return true
  } catch (error) {
    try {
      const raced = await payload.find({
        collection: COLLECTIONS.jobRuns,
        where,
        limit: 1,
        pagination: false,
        depth: 0,
        overrideAccess: true,
      })
      if (raced.docs.length > 0) return false
    } catch {
      // Keep the create failure as the useful error if the confirmation read also fails.
    }
    throw error
  }
}

async function latestRun(payload: Payload, job: string, status?: string) {
  const page = await payload.find({
    collection: COLLECTIONS.jobRuns,
    where:
      status === undefined
        ? { job: { equals: job } }
        : { and: [{ job: { equals: job } }, { status: { equals: status } }] },
    sort: '-windowStart',
    limit: 1,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return page.docs[0]
}

/** Payload-backed idempotency and continuation state for scheduled jobs. */
export function createJobRunStore(payload: Payload): JobRunStore {
  return {
    claim: (job, window) => claimJob(payload, job, window),
    finish: (job, window, result) => finishRun(payload, { job, ...window }, result),
    getCursor: async (job) => {
      // A successful claim inserts a new running row before the dispatcher asks for a cursor.
      // Read the previous completed run so that the new row's empty cursor is never used.
      const row = await latestRun(payload, job, 'completed')
      return row === undefined ? undefined : cursor(row)
    },
    // The dispatcher completes the run afterwards, so a run that fails mid-way never becomes the cursor source.
    saveCursor: async (job, value) => {
      const row = await latestRun(payload, job)
      if (row !== undefined)
        await payload.update({
          collection: COLLECTIONS.jobRuns,
          id: row.id,
          data: {
            cursor: value === undefined ? null : { id: value.id, updatedAt: value.updatedAt },
          },
          overrideAccess: true,
        })
    },
  }
}
