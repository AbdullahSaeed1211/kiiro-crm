import { listTaskRows } from '@ops/adapter-payload'
import { err, invalidInput, ok, type Result } from '@ops/kernel'
import type { ProjectRecord, TaskRecord } from '@ops/module-work'
import type { Sort, Where } from 'payload'
import { z } from 'zod'
import { workCommandDeps, type RequestContext } from '@/server/container'
import { pageOf, pageWindowOf, type PageOf } from './page-window'

const csv = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .string()
    .transform((text) => text.split(',').filter((part) => part !== ''))
    .pipe(z.array(z.enum(values)).min(1))
    .optional()

const blankless = (url: URL) => Object.fromEntries([...url.searchParams].filter(([, value]) => value !== ''))

// Text filters plus the queue-oriented ones; unknown parameters are ignored.
const taskListQuery = z.object({
  q: z.string().optional(),
  stageId: z.string().optional(),
  assigneeId: z.string().optional(),
  projectId: z.string().optional(),
  unassigned: z.enum(['true', 'false']).optional(),
  stageCategory: csv(['backlog', 'open', 'active', 'waiting', 'done_success', 'done_failure', 'cancelled']),
  priority: csv(['none', 'low', 'medium', 'high', 'urgent']),
  dueBefore: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(['rank', 'priority', 'due']).default('rank'),
})
type TaskListQuery = z.output<typeof taskListQuery>

function recordFilters(query: TaskListQuery): Where[] {
  const clauses: Where[] = []
  if (query.q !== undefined) clauses.push({ title: { contains: query.q } })
  if (query.stageId !== undefined) clauses.push({ stageId: { equals: query.stageId } })
  if (query.assigneeId !== undefined) clauses.push({ assignees: { in: [query.assigneeId] } })
  if (query.projectId !== undefined) clauses.push({ project: { equals: query.projectId } })
  return clauses
}

function taskFilters(query: TaskListQuery): Where {
  const clauses = recordFilters(query)
  if (query.unassigned === 'true') clauses.push({ primaryAssigneeId: { exists: false } })
  if (query.priority !== undefined) clauses.push({ priority: { in: query.priority } })
  if (query.dueBefore !== undefined) clauses.push({ dueAt: { less_than: query.dueBefore } })
  return clauses.length === 0 ? {} : { and: clauses }
}

const SORTS: Readonly<Record<TaskListQuery['sort'], Sort>> = {
  rank: ['rank', 'id'],
  priority: ['-priorityWeight', 'rank', 'id'],
  due: ['dueAt', 'rank', 'id'],
}

/** One page of the tasks the actor may see for `GET /api/v1/tasks`, each with its stage category. */
export async function listTaskRecords(context: RequestContext, url: URL): Promise<Result<PageOf<TaskRecord>>> {
  const window = pageWindowOf(url)
  if (!window.ok) return window
  const parsed = taskListQuery.safeParse(blankless(url))
  if (!parsed.success) return err(invalidInput('task filters are invalid', parsed.error.issues))
  const found = await listTaskRows(context.req, {
    where: taskFilters(parsed.data),
    sort: SORTS[parsed.data.sort],
    dueAtNullsLast: parsed.data.sort === 'due',
    ...(parsed.data.stageCategory === undefined ? {} : { stageCategories: parsed.data.stageCategory }),
    page: window.value.page,
    limit: window.value.limit,
  })
  return ok(pageOf(found, window.value))
}

/** One page of the projects the actor may see, by name, for `GET /api/v1/projects`. */
export async function listProjectRecords(context: RequestContext, url: URL): Promise<Result<PageOf<ProjectRecord>>> {
  const window = pageWindowOf(url)
  if (!window.ok) return window
  const found = await (await workCommandDeps(context)).repo.listProjectsPage(window.value.page, window.value.limit)
  return ok(pageOf(found, window.value))
}
