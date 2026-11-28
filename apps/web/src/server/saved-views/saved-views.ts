import { domainError, err, ok, type Result } from '@ops/kernel'
import { z } from 'zod'
import type { RequestContext } from '../container'
import { actionFailure } from '../action-result'

const VIEW_RECORD_TYPES = ['organization', 'contact', 'lead', 'deal', 'project', 'task'] as const
const VIEW_KINDS = ['table', 'board', 'calendar', 'timeline'] as const

export const leadFilterSchema = z
  .object({
    q: z.string().trim().max(200).optional(),
    stages: z.array(z.string().min(1)).max(20).optional(),
    source: z.string().optional(),
    owner: z.string().optional(),
  })
  .strict()

const DEFAULT_SORT = { field: 'createdAt', direction: 'desc' }

export const saveViewSchema = z
  .object({
    recordType: z.enum(VIEW_RECORD_TYPES),
    name: z.string().trim().min(1).max(120),
    kind: z.enum(VIEW_KINDS).default('table'),
    filter: z.record(z.string(), z.unknown()).nullable().default(null),
    sort: z.record(z.string(), z.unknown()).default(DEFAULT_SORT),
    columns: z.array(z.string().min(1).max(60)).max(40).default([]),
    shared: z.boolean().default(false),
  })
  .strict()
  .superRefine((view, ctx) => {
    const bad = view.recordType === 'lead' && view.filter !== null && !leadFilterSchema.safeParse(view.filter).success
    if (bad) ctx.addIssue({ code: 'custom', path: ['filter'], message: 'Use q, stages, source or owner.' })
  })

export type SaveView = z.output<typeof saveViewSchema>

export const viewListQuery = z.object({ recordType: z.enum(VIEW_RECORD_TYPES) })

const isManagerUp = (context: RequestContext): boolean =>
  context.actor.role === 'owner' || context.actor.role === 'manager'

function failure(error: unknown, name: string, fallback: string) {
  const { error: failed } = actionFailure(error, name, fallback)
  return err(domainError(failed.code, failed.message))
}

/** Saves a personal view of the caller, or a shared view when the caller is an owner or manager. */
export async function saveView(context: RequestContext, input: SaveView): Promise<Result<{ id: string }>> {
  const { shared, ...view } = input
  if (shared && !isManagerUp(context))
    return err(domainError('FORBIDDEN', 'Only an owner or manager can save a shared view.'))
  try {
    const created = await context.payload.create({
      collection: 'savedViews',
      data: { ...view, owner: shared ? null : String(context.actor.id) },
      depth: 0,
      overrideAccess: false,
      req: context.req,
    })
    return ok({ id: created.id })
  } catch (error) {
    return failure(error, 'saveView', 'Unable to save the view.')
  }
}

/** Deletes a view the caller can see: their own, or a shared one when they are an owner or manager. */
export async function deleteView(context: RequestContext, id: string): Promise<Result<{ id: string }>> {
  try {
    const found = await context.payload.find({
      collection: 'savedViews',
      where: { id: { equals: id } },
      limit: 1,
      depth: 0,
      overrideAccess: false,
      req: context.req,
    })
    if (found.docs.length === 0) return err(domainError('NOT_FOUND', 'Saved view not found.'))
    await context.payload.delete({ collection: 'savedViews', id, overrideAccess: false, req: context.req })
    return ok({ id })
  } catch (error) {
    return failure(error, 'deleteView', 'Unable to delete the view.')
  }
}
