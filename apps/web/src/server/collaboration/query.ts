import { domainError, err, invalidInput, ok, type Result } from '@ops/kernel'
import { z } from 'zod'

const RECORD_TYPES = ['organization', 'contact', 'lead', 'deal', 'project', 'task'] as const

const recordQuery = (max: number, fallback: number) =>
  z.object({
    recordType: z.enum(RECORD_TYPES),
    recordId: z.string().trim().min(1).max(64),
    limit: z.coerce.number().int().min(1).max(max).default(fallback),
  })

/** Validates the query string of a read endpoint; a failure names each bad parameter. */
export function readQuery<T>(request: Request, schema: z.ZodType<T>): Result<T> {
  const raw: Record<string, string> = {}
  for (const [key, value] of new URL(request.url).searchParams) raw[key] = value
  const parsed = schema.safeParse(raw)
  return parsed.success ? ok(parsed.data) : err(invalidInput('Some parameters are not valid.', parsed.error.issues))
}

export const commentsQuery = recordQuery(50, 20)
export const emailQuery = recordQuery(20, 10)
export const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) })
export const recordTypeSchema = z.enum(RECORD_TYPES)
export const matchQuery = z.object({ email: z.string().trim().toLowerCase().min(3).max(320) })

export const notFound = () => err(domainError('NOT_FOUND', 'Not found.'))
