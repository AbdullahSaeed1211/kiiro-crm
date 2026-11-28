import { z } from 'zod'

export const GUIDE_RECORD_TYPES = ['lead', 'deal', 'contact', 'organization', 'project', 'task'] as const
export const GUIDE_STATUSES = ['draft', 'active', 'archived'] as const
export const GUIDE_HISTORY_MAX = 10
export const GUIDE_MATCH_BODY_MAX = 6_000

const id = z.string().trim().min(1).max(64)
const title = z.string().trim().min(1, 'Enter a title.').max(200, 'Use 200 characters or fewer.')
const body = z.string().max(20_000, 'Use 20,000 characters or fewer.')
const version = z.number().int().min(0)
const keyword = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .transform((value) => value.toLowerCase())

export const guideAppliesToSchema = z.strictObject({
  recordType: z.enum(GUIDE_RECORD_TYPES).nullable().optional(),
  projectId: id.nullable().optional(),
  groupId: id.nullable().optional(),
  keywords: z.array(keyword).max(10, 'Use 10 keywords or fewer.').default([]),
})

export const createGuideSchema = z.strictObject({
  title,
  body: body.default(''),
  appliesTo: guideAppliesToSchema.default({ keywords: [] }),
  status: z.enum(['draft', 'active']).optional(),
})

export const updateGuideSchema = z.strictObject({
  guideId: id,
  expectedUpdatedAt: version,
  patch: z
    .strictObject({
      title: title.optional(),
      body: body.optional(),
      appliesTo: guideAppliesToSchema.optional(),
      status: z.enum(['draft', 'active']).optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, 'Change at least one field.'),
})

export const revertGuideSchema = z.strictObject({
  guideId: id,
  version: z.number().int().min(1),
  expectedUpdatedAt: version,
})
export const archiveGuideSchema = z.strictObject({ guideId: id, expectedUpdatedAt: version.optional() })
export const restoreGuideSchema = z.strictObject({ guideId: id, expectedUpdatedAt: version })

export const listGuidesSchema = z.strictObject({
  q: z.string().trim().max(200).optional(),
  recordType: z.enum(GUIDE_RECORD_TYPES).optional(),
  status: z.enum(GUIDE_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const matchGuidesSchema = z.strictObject({ taskId: id })
