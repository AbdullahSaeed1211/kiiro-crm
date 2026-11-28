import { z } from 'zod'
import { LEASE_DEFAULT_SECONDS, LEASE_MAX_SECONDS, LEASE_MIN_SECONDS } from './domain/queue'

const id = z.string().min(1)
const leaseSeconds = z
  .number()
  .int()
  .min(LEASE_MIN_SECONDS, 'Use at least 60 seconds.')
  .max(LEASE_MAX_SECONDS, 'Use at most 14,400 seconds.')
  .default(LEASE_DEFAULT_SECONDS)

// Query strings arrive as text, so numbers are coerced; unknown parameters are ignored.
export const taskQueueSchema = z.object({
  limit: z.coerce.number({ error: 'Use 1 to 20.' }).int().min(1, 'Use 1 to 20.').max(20, 'Use 1 to 20.').default(5),
  projectId: id.optional(),
  groupId: id.optional(),
  minPriority: z.enum(['none', 'low', 'medium', 'high', 'urgent']).optional(),
})

export const claimTaskSchema = z.strictObject({ taskId: id, leaseSeconds })

// Without expectedUpdatedAt the server uses the version it reads; the write is still compare-and-set.
const MINUTES = 'Use whole minutes, 1 to 1,440.'

export const finishTaskSchema = z.strictObject({
  taskId: id,
  expectedUpdatedAt: z.number().optional(),
  note: z
    .string({ error: 'Write the note as text.' })
    .trim()
    .min(1, 'Write a note or leave it out.')
    .max(4000, 'Use 4,000 characters or fewer.')
    .optional(),
  minutes: z.number({ error: MINUTES }).int(MINUTES).min(1, MINUTES).max(1440, MINUTES).optional(),
})

export const releaseTaskSchema = z.strictObject({
  taskId: id,
  reason: z
    .string({ error: 'Give a reason.' })
    .trim()
    .min(1, 'Give a reason.')
    .max(500, 'Use 500 characters or fewer.'),
})
