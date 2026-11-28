import { asId, err, invalidInput, newId, ok, type Id } from '@ops/kernel'
import type { Workflow } from '@ops/platform'
import { hasOpenChildren } from '../domain/rules'
import type { TaskCompletionWrite } from '../ports/queue'
import type { WorkDeps, WorkResult, WorkTaskRecord } from '../ports/work'
import { finishTaskSchema } from '../queue-schema'
import { fail } from './input'
import { taskResource } from './task-access'
import { spawnNextOccurrence } from './task-stage'

const DAY_MS = 86_400_000

interface FinishedTask {
  readonly id: Id
  readonly completedAt: number
  readonly updatedAt: number
  readonly noteId?: Id
  readonly timeId?: Id
  readonly alreadyDone?: true
}

interface FinishInput {
  readonly expectedUpdatedAt?: number | undefined
  readonly note?: string | undefined
  readonly minutes?: number | undefined
}

const written = (noteId: Id | null | undefined, timeId: Id | null | undefined) => ({
  ...(noteId === null || noteId === undefined ? {} : { noteId }),
  ...(timeId === null || timeId === undefined ? {} : { timeId }),
})

// A retry is the same caller's latest completion with the same note (or none sent); anything else conflicts.
async function retried(
  deps: WorkDeps,
  task: WorkTaskRecord,
  note: string | undefined,
): Promise<WorkResult<FinishedTask>> {
  const last = await deps.repo.lastCompletion(task.id)
  if (last?.actorId !== deps.actor.id || (note !== undefined && last.noteBody !== note))
    return fail('CONFLICT', 'task is already completed')
  return ok({
    id: task.id,
    completedAt: task.completedAt ?? last.completedAt,
    updatedAt: task.updatedAt,
    ...written(last.noteId, last.timeId),
    alreadyDone: true,
  })
}

function completionWrite(deps: WorkDeps, task: WorkTaskRecord, input: FinishInput & { readonly doneId: Id }) {
  const done = { id: input.doneId }
  const now = deps.clock.now()
  const actorId = deps.actor.id
  const note = input.note === undefined ? undefined : { id: newId(), body: input.note }
  const time =
    input.minutes === undefined ? undefined : { id: newId(), minutes: input.minutes, day: now - (now % DAY_MS) }
  const write: TaskCompletionWrite = {
    taskId: task.id,
    expectedUpdatedAt: input.expectedUpdatedAt ?? task.updatedAt,
    actorId,
    completedAt: now,
    stage: {
      toStageId: done.id,
      stageEnteredAt: now,
      transition: {
        record: { type: 'task', id: task.id },
        workflowId: task.workflowId,
        fromStageId: task.stageId,
        toStageId: done.id,
        fromCategory: task.stageCategory,
        toCategory: 'done_success',
        changedBy: actorId,
        changedAt: now,
        durationMs: Math.max(0, now - task.stageEnteredAt),
      },
    },
    ...(note === undefined ? {} : { note }),
    ...(time === undefined ? {} : { time }),
    activities: [{ verb: 'task.completed', actorId, data: written(note?.id, time?.id), occurredAt: now }],
  }
  return write
}

async function doneStage(deps: WorkDeps, task: WorkTaskRecord): Promise<WorkResult<{ id: Id }>> {
  const [workflow, children]: [Workflow | undefined, readonly WorkTaskRecord[]] = await Promise.all([
    deps.repo.loadWorkflow(task.workflowId),
    deps.repo.listChildren(task.id),
  ])
  const done = workflow?.stages.find((stage) => stage.category === 'done_success')
  if (done === undefined) return fail('VALIDATION', 'task workflow has no completed stage')
  if (hasOpenChildren(children)) return fail('CONFLICT', 'parent task has open subtasks')
  return ok(done)
}

async function finishable(
  deps: WorkDeps,
  task: WorkTaskRecord,
  expectedUpdatedAt: number | undefined,
): Promise<WorkResult<{ id: Id }>> {
  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== task.updatedAt)
    return fail('CONFLICT', 'task was updated by someone else')
  return doneStage(deps, task)
}

// A repeating task makes its next occurrence once this one is done.
async function finished(
  deps: WorkDeps,
  task: WorkTaskRecord,
  { write, updatedAt }: { readonly write: TaskCompletionWrite; readonly updatedAt: number },
): Promise<WorkResult<FinishedTask>> {
  if (task.repeat !== 'none') await spawnNextOccurrence(deps, { ...task, updatedAt, completedAt: write.completedAt })
  return ok({ id: task.id, completedAt: write.completedAt, updatedAt, ...written(write.note?.id, write.time?.id) })
}

/** Completes a task with an optional note and time entry in one all-or-nothing write; a retry answers alreadyDone. */
export async function finishTask(deps: WorkDeps, input: unknown): Promise<WorkResult<FinishedTask>> {
  const parsed = finishTaskSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('completion input is invalid', parsed.error.issues))
  const task = await deps.repo.getTask(asId(parsed.data.taskId))
  if (task === undefined) return fail('NOT_FOUND', 'task not found')
  if (!deps.can(deps.actor, 'update', taskResource(task))) return fail('FORBIDDEN', 'not allowed to update this task')
  if (task.stageCategory === 'done_success') return retried(deps, task, parsed.data.note)
  const ready = await finishable(deps, task, parsed.data.expectedUpdatedAt)
  if (!ready.ok) return ready
  const write = completionWrite(deps, task, { ...parsed.data, doneId: ready.value.id })
  const saved = await deps.repo.saveTaskCompletion(write)
  if (saved === undefined) return fail('CONFLICT', 'task was updated by someone else')
  return finished(deps, task, { write, updatedAt: saved.updatedAt })
}
