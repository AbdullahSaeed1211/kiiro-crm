import { ok, type Id } from '@ops/kernel'
import type { Workflow } from '@ops/platform'
import type { ProjectRecord, WorkDeps } from '../ports/work'
import { createTaskSchema } from '../schema'
import { createTask, moveTask } from './tasks'
import {
  cell,
  dayCell,
  firstIssue,
  lower,
  oneByName,
  optionally,
  personId,
  type Cells,
  type Part,
  type RowOutcome,
  type WorkImportLookups,
} from './import-resolve'

export const TASK_COLUMNS = [
  'title',
  'description',
  'priority',
  'startAt',
  'dueAt',
  'stage',
  'project',
  'assignee',
  'repeat',
] as const

interface TaskContext {
  readonly deps: WorkDeps
  readonly lookups: WorkImportLookups
  readonly dryRun: boolean
  readonly workflow: Workflow
  readonly projects: readonly ProjectRecord[]
  readonly seen: Set<string>
}

interface TaskParts {
  readonly input: Record<string, unknown>
  readonly stageId: Id | undefined
}

/** Two rows are the same task when they share a title, a project and a due date. */
const taskKey = (title: string, projectId: string | null | undefined, dueAt: number | null | undefined): string =>
  `${lower(title)}|${projectId ?? ''}|${String(dueAt ?? '')}`

/** The dates of a row: start and due, each blank or a valid day. */
function taskDates(cells: Cells): Part<{ readonly startAt: number | undefined; readonly dueAt: number | undefined }> {
  const startAt = dayCell(cells, 'startAt')
  if ('error' in startAt) return startAt
  const dueAt = dayCell(cells, 'dueAt')
  return 'error' in dueAt ? dueAt : { value: { startAt: startAt.value, dueAt: dueAt.value } }
}

/** The records a row names: its project, its assignee and its stage, each blank or resolved. */
function taskLinks(
  ctx: TaskContext,
  cells: Cells,
): Part<{
  readonly projectId: Id | undefined
  readonly assigneeIds: Id[] | undefined
  readonly stageId: Id | undefined
}> {
  const project = optionally(cell(cells, 'project'), (name) => oneByName(ctx.projects, name, 'project'))
  if ('error' in project) return project
  const assignee = optionally(cell(cells, 'assignee'), (value) => personId(ctx.lookups.people, value, 'assignee'))
  if ('error' in assignee) return assignee
  const stage = optionally(cell(cells, 'stage'), (name) => oneByName(ctx.workflow.stages, name, 'stage'))
  if ('error' in stage) return stage
  return {
    value: {
      projectId: project.value?.id,
      assigneeIds: assignee.value === undefined ? undefined : [assignee.value],
      stageId: stage.value?.id,
    },
  }
}

function taskParts(ctx: TaskContext, cells: Cells): Part<TaskParts> {
  const links = taskLinks(ctx, cells)
  if ('error' in links) return links
  const dates = taskDates(cells)
  if ('error' in dates) return dates
  const { stageId, ...linked } = links.value
  return {
    value: {
      stageId,
      input: {
        title: cell(cells, 'title'),
        description: cell(cells, 'description'),
        priority: cell(cells, 'priority')?.toLowerCase(),
        repeat: cell(cells, 'repeat')?.toLowerCase(),
        ...dates.value,
        ...linked,
      },
    },
  }
}

/** Creates the task through the app's own command, then moves it to the named stage; returns a problem message. */
function createInStage(ctx: TaskContext, parts: TaskParts): Promise<string | undefined> {
  const { deps } = ctx
  return deps.uow.run(async () => {
    const created = await createTask(deps, parts.input)
    if (!created.ok) return created.error.message
    if (parts.stageId === undefined || parts.stageId === created.value.stageId) return undefined
    const moved = await moveTask(deps, {
      taskId: created.value.id,
      toStageId: parts.stageId,
      expectedUpdatedAt: created.value.updatedAt,
    })
    return moved.ok ? undefined : `the task was created but could not move to its stage: ${moved.error.message}`
  })
}

async function importTask(ctx: TaskContext, cells: Cells): Promise<RowOutcome> {
  const parts = taskParts(ctx, cells)
  if ('error' in parts) return parts
  const parsed = createTaskSchema.safeParse(parts.value.input)
  if (!parsed.success) return { error: firstIssue(parsed.error) }
  const key = taskKey(parsed.data.title, parsed.data.projectId, parsed.data.dueAt)
  if (ctx.seen.has(key)) return 'skipped'
  const problem = ctx.dryRun ? undefined : await createInStage(ctx, parts.value)
  if (problem !== undefined) return { error: problem }
  ctx.seen.add(key)
  return 'created'
}

/** Loads the task workflow, the projects the actor can read and the tasks that already exist. */
export async function taskImporter(deps: WorkDeps, lookups: WorkImportLookups, dryRun: boolean) {
  const workflow = await deps.repo.loadDefaultWorkflow('task')
  if (!workflow.ok) return workflow
  const [projects, tasks] = await Promise.all([deps.repo.listProjects(), deps.repo.listTasks()])
  const visible = projects.filter((project) =>
    deps.can(deps.actor, 'read', {
      type: 'project',
      assigneeIds: project.memberIds,
      ...(project.ownerId === null ? {} : { ownerId: project.ownerId }),
    }),
  )
  const seen = new Set(tasks.map((task) => taskKey(task.title, task.projectId, task.dueAt)))
  const ctx: TaskContext = { deps, lookups, dryRun, workflow: workflow.value, projects: visible, seen }
  return ok((cells: Cells) => importTask(ctx, cells))
}
