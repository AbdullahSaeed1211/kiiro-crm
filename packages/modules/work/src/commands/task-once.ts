import { ok } from '@ops/kernel'
import type { WorkDeps, WorkResult, WorkTaskRecord } from '../ports/work'
import { fail } from './input'
import { taskResource } from './task-access'
import { parseCreate } from './task-input'
import { createTask } from './tasks'

/** A created task, or the earlier task that already holds the request key. */
export interface CreatedOnce {
  readonly task: WorkTaskRecord
  readonly duplicate: boolean
}

function existing(deps: WorkDeps, task: WorkTaskRecord): WorkResult<CreatedOnce> {
  return deps.can(deps.actor, 'read', taskResource(task))
    ? ok({ task, duplicate: true })
    : fail('CONFLICT', 'This request key is already in use')
}

/** Creates a task, or returns the one an earlier call with the same `requestKey` created; a keyless call always creates. */
export async function createTaskOnce(deps: WorkDeps, input: unknown): Promise<WorkResult<CreatedOnce>> {
  const parsed = parseCreate(input)
  if (!parsed.ok) return parsed
  const key = parsed.value.requestKey
  const earlier = key === undefined ? undefined : await deps.repo.findTaskByRequestKey(key)
  if (earlier !== undefined) return existing(deps, earlier)
  const created = await createTask(deps, input)
  if (created.ok) return ok({ task: created.value, duplicate: false })
  const lost = key !== undefined && created.error.code === 'CONFLICT'
  const winner = lost ? await deps.repo.findTaskByRequestKey(key) : undefined
  return winner === undefined ? created : existing(deps, winner)
}
