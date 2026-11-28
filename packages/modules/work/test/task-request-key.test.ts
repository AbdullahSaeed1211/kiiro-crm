import { ok } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import { createTaskOnce } from '../src/commands/task-once'
import type { WorkRepository, WorkTaskRecord } from '../src/ports/work'
import { createMemoryRepo, depsFor, task } from './memory-work'

// A race no single response shows: every create misses the lookup, and the unique index lets only one task in.
function keyedRepo() {
  const byKey = new Map<string, WorkTaskRecord>()
  const repo = {
    ...createMemoryRepo(),
    findTaskByRequestKey: async (key: string) => {
      await Promise.resolve()
      return byKey.get(key)
    },
    createTask: async (draft: { requestKey?: string }) => {
      await Promise.resolve()
      if (draft.requestKey !== undefined && byKey.has(draft.requestKey)) {
        return { ok: false as const, error: { code: 'CONFLICT' as const, message: 'taken' } }
      }
      const created = task(`task-${String(byKey.size + 1)}`)
      if (draft.requestKey !== undefined) byKey.set(draft.requestKey, created)
      return ok(created)
    },
  } as unknown as WorkRepository
  return { repo, byKey }
}

describe('createTaskOnce', () => {
  it('returns the winner as a duplicate when concurrent creates share a key', async () => {
    const { repo, byKey } = keyedRepo()
    const deps = depsFor({ repo })
    const results = await Promise.all(
      Array.from({ length: 5 }, () => createTaskOnce(deps, { title: 'Bulk item', requestKey: 'k1' })),
    )
    expect(results.every((result) => result.ok)).toBe(true)
    expect(byKey.size).toBe(1)
    const flags = results.map((result) => (result.ok ? result.value.duplicate : undefined))
    expect(flags.filter((flag) => flag === false)).toHaveLength(1)
    const ids = new Set(results.map((result) => (result.ok ? result.value.task.id : undefined)))
    expect(ids.size).toBe(1)
  })
})
