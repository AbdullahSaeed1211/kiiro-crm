import { z } from 'zod'

const DAY_MS = 86_400_000

/** Time logged on a task by the caller; `day` is a UTC calendar day that is not in the future. */
export const addTimeSchema = z.object({
  taskId: z.string().trim().min(1).max(64),
  minutes: z.number().int().min(1).max(1440),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, 'Use YYYY-MM-DD.')
    .refine((value) => {
      const ms = Date.parse(`${value}T00:00:00.000Z`)
      return Number.isFinite(ms) && ms <= Date.now() + DAY_MS
    }, 'Choose a real day that is not in the future.')
    .optional(),
  note: z.string().trim().max(500).optional(),
})
