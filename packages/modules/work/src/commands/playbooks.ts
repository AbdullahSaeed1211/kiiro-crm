import { err, invalidInput, ok } from '@ops/kernel'
import type { Actor } from '@ops/platform'
import { playbooksSchema, type Playbook } from '../domain/playbooks'
import type { WorkResult } from '../ports/work'
import { fail, isManagerUp } from './input'

/** Where the tenant's playbooks are kept; `load` returns the stored value as is. */
export interface PlaybookStore {
  load(): Promise<unknown>
  save(playbooks: readonly Playbook[]): Promise<void>
}

export interface PlaybookDeps {
  readonly actor: Actor
  readonly store: PlaybookStore
}

/** The tenant's playbooks; a stored value that no longer validates reads as none. Owners and managers only. */
export async function listPlaybooks(deps: PlaybookDeps): Promise<WorkResult<readonly Playbook[]>> {
  if (!isManagerUp(deps.actor)) return fail('FORBIDDEN', 'Only owners and managers can see playbooks.')
  const parsed = playbooksSchema.safeParse((await deps.store.load()) ?? [])
  return ok(parsed.success ? parsed.data : [])
}

/** Replaces the tenant's playbooks; owners and managers only, at most one runs on won deals. */
export async function replacePlaybooks(deps: PlaybookDeps, input: unknown): Promise<WorkResult<readonly Playbook[]>> {
  if (!isManagerUp(deps.actor)) return fail('FORBIDDEN', 'Only owners and managers can change playbooks.')
  const parsed = playbooksSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('Check the playbooks and try again.', parsed.error.issues))
  await deps.store.save(parsed.data)
  return ok(parsed.data)
}
