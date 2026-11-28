import { describe, expect, it } from 'vitest'
import { listPlaybooks, replacePlaybooks, type PlaybookStore } from '../src'
import { actor } from './memory-work'

const SET = [{ id: 'p1', name: 'Acme onboarding', onDealWon: true, tasks: [{ title: 'Kickoff', dueInDays: 2 }] }]

function memoryStore(): PlaybookStore & { saved: unknown } {
  const store = {
    saved: undefined as unknown,
    load: () => Promise.resolve(store.saved),
    save: (playbooks: readonly unknown[]) => {
      store.saved = playbooks
      return Promise.resolve()
    },
  }
  return store
}

describe('playbooks', () => {
  it('refuses staff on read and write and leaves the stored set alone', async () => {
    const store = memoryStore()
    const staff = { actor: actor('staff'), store }
    const written = await replacePlaybooks(staff, SET)
    const read = await listPlaybooks(staff)
    expect(written.ok ? 'ok' : written.error.code).toBe('FORBIDDEN')
    expect(read.ok ? 'ok' : read.error.code).toBe('FORBIDDEN')
    expect(store.saved).toBeUndefined()
  })

  it('saves nothing when two playbooks run on won deals', async () => {
    const store = memoryStore()
    const twin = { ...SET[0], id: 'p2' }
    const result = await replacePlaybooks({ actor: actor('manager'), store }, [...SET, twin])
    expect(result.ok ? 'ok' : result.error.code).toBe('VALIDATION')
    expect(store.saved).toBeUndefined()
  })

  it('returns the saved set on read for a manager', async () => {
    const store = memoryStore()
    const manager = { actor: actor('manager'), store }
    await replacePlaybooks(manager, SET)
    const read = await listPlaybooks(manager)
    expect(read.ok ? read.value : []).toEqual(SET)
  })
})
