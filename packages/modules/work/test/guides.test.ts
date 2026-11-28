import { fixedClock } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import {
  archiveGuide,
  createGuide,
  revertGuide,
  updateGuide,
  type GuideDeps,
  type GuideRecord,
  type GuideRepository,
} from '../src'
import { actor } from './memory-work'

// In-memory guides with the same compare-and-set contract as the Payload repository.
function memoryGuides(role: 'staff' | 'manager') {
  const rows = new Map<string, GuideRecord>()
  const audit: string[] = []
  let tick = 1
  const repo: GuideRepository = {
    list: () => Promise.resolve([...rows.values()]),
    get: (id) => Promise.resolve(rows.get(id)),
    create: (data) => {
      const row = { ...data, id: `g${String(rows.size + 1)}`, updatedAt: tick++ }
      rows.set(row.id, row)
      return Promise.resolve(row)
    },
    update: (id, expected, data) => {
      if (rows.get(id)?.updatedAt !== expected) return Promise.resolve(undefined)
      const row = { ...data, id, updatedAt: tick++ }
      rows.set(id, row)
      return Promise.resolve(row)
    },
    taskFacts: () => Promise.resolve(undefined),
    matchCandidates: () => Promise.resolve([]),
  }
  const deps = (as: 'staff' | 'manager' = role): GuideDeps => ({
    actor: actor(as, as),
    clock: fixedClock(0),
    repo,
    audit: (event) => {
      audit.push(`${event.verb}:${String(event.version)}`)
      return Promise.resolve()
    },
  })
  return { rows, audit, deps }
}

describe('guides', () => {
  it('keeps staff edits and reverts from changing an active guide status, and audits every write', async () => {
    const { rows, audit, deps } = memoryGuides('staff')
    const created = await createGuide(deps('manager'), { title: 'SOP', body: 'v1', status: 'active' })
    if (!created.ok) throw new Error('create failed')
    const edited = await updateGuide(deps(), { guideId: 'g1', expectedUpdatedAt: 1, patch: { body: 'v2' } })
    const reverted = await revertGuide(deps(), { guideId: 'g1', version: 1, expectedUpdatedAt: 2 })
    expect([edited.ok, reverted.ok]).toEqual([true, true])
    expect(rows.get('g1')).toMatchObject({ status: 'active', version: 3, body: 'v1', updatedById: 'staff' })
    expect(rows.get('g1')?.history.map((entry) => entry.version)).toEqual([2, 1])
    expect(audit).toEqual(['guide.created:1', 'guide.updated:2', 'guide.reverted:3'])
  })

  it('refuses status changes by staff without writing', async () => {
    const { rows, audit, deps } = memoryGuides('staff')
    await createGuide(deps(), { title: 'SOP' })
    const results = await Promise.all([
      createGuide(deps(), { title: 'x', status: 'active' }),
      updateGuide(deps(), { guideId: 'g1', expectedUpdatedAt: 1, patch: { status: 'active' } }),
      archiveGuide(deps(), { guideId: 'g1' }),
    ])
    expect(results.map((result) => (result.ok ? 'ok' : result.error.code))).toEqual([
      'FORBIDDEN',
      'FORBIDDEN',
      'FORBIDDEN',
    ])
    expect(rows.get('g1')?.status).toBe('draft')
    expect(audit).toEqual(['guide.created:1'])
  })
})
