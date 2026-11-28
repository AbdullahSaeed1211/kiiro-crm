import { asId } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import {
  answerContentAsClient,
  answerDeliverableAsClient,
  approveContentBatchAsClient,
  updateContentItem,
} from '../src'
import { contentItem, memoryApproval, OTHER, who } from './memory-client-approval'
import { actor, depsFor, project } from './memory-work'

const approve = { deliverableId: 'd1', version: 7, decision: 'approve' } as const

describe('a client answering a deliverable through their portal link', () => {
  it('records one answer for the contact, with an activity entry and a notification', async () => {
    const memory = memoryApproval()
    const result = await answerDeliverableAsClient(memory.deps, who(), approve)
    expect(result.ok).toBe(true)
    const saved = memory.deliverables.get(asId('d1'))
    expect(saved).toMatchObject({ status: 'approved', respondedByContactId: 'contact', respondedBy: null })
    expect(memory.activity).toHaveLength(1)
    expect(memory.activity[0]).toMatchObject({ via: 'client_portal', contactName: 'Pat Client', status: 'approved' })
    expect(memory.events).toHaveLength(1)
    expect(memory.events[0]?.recipientIds).toContain('manager')
  })

  it('refuses a second answer and records nothing more', async () => {
    const memory = memoryApproval()
    await answerDeliverableAsClient(memory.deps, who(), approve)
    const again = await answerDeliverableAsClient(memory.deps, who(), approve)
    expect(again).toMatchObject({ ok: false, error: { code: 'CONFLICT', message: 'This was already answered.' } })
    expect(memory.activity).toHaveLength(1)
    expect(memory.events).toHaveLength(1)
  })

  it('refuses an answer to a version that was edited or re-sent since the client read it', async () => {
    const memory = memoryApproval()
    const result = await answerDeliverableAsClient(memory.deps, who(), { ...approve, version: 6 })
    expect(result).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
    expect(memory.deliverables.get(asId('d1'))?.status).toBe('sent_to_client')
  })
})

describe('a client answering a deliverable from the wrong place or too often', () => {
  it('does not let another company reach the deliverable', async () => {
    const memory = memoryApproval()
    const result = await answerDeliverableAsClient(memory.deps, who(OTHER), approve)
    expect(result).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(memory.deliverables.get(asId('d1'))?.status).toBe('sent_to_client')
  })

  it('asks for a note when changes are requested', async () => {
    const memory = memoryApproval()
    const result = await answerDeliverableAsClient(memory.deps, who(), { ...approve, decision: 'request_changes' })
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION', details: { fields: { note: 'Say what should change.' } } },
    })
    expect(memory.activity).toHaveLength(0)
  })

  it('answers 429 with how long to wait when the link answers too often', async () => {
    const memory = memoryApproval({ allowed: false })
    const result = await answerDeliverableAsClient(memory.deps, who(), approve)
    expect(result).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED', details: { retryAfterSeconds: 42 } } })
  })
})

describe('a client answering content', () => {
  it('approves a batch once and reports the item that changed meanwhile', async () => {
    const memory = memoryApproval()
    memory.content.set(asId('c2'), contentItem({ id: asId('c2'), updatedAt: 9 }))
    const result = await approveContentBatchAsClient(memory.deps, who(), {
      items: [
        { contentItemId: 'c1', version: 7 },
        { contentItemId: 'c2', version: 8 },
      ],
    })
    expect(result).toEqual({ ok: true, value: { approved: 1, refused: 1 } })
    expect(memory.content.get(asId('c1'))?.status).toBe('approved')
    expect(memory.content.get(asId('c2'))?.status).toBe('awaiting_approval')
    expect(memory.events).toHaveLength(1)
  })

  it('does not show or accept an item that was never sent for approval', async () => {
    const memory = memoryApproval()
    memory.content.set(asId('c1'), contentItem({ status: 'draft', approvalSentAt: null }))
    const result = await answerContentAsClient(memory.deps, who(), {
      contentItemId: 'c1',
      version: 7,
      decision: 'approve',
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
  })
})

describe('staff changing content that is in the approval flow', () => {
  const staffDeps = (item: ReturnType<typeof contentItem>) => {
    const saved: Record<string, unknown>[] = []
    const deps = depsFor({
      actor: actor('manager', 'manager'),
      repo: {
        ...depsFor().repo,
        getProject: () => Promise.resolve(project()),
        getContentItem: () => Promise.resolve(item),
        updateContentItem: (_id, patch) => {
          saved.push(patch)
          return Promise.resolve({ ...item, ...patch })
        },
      },
    })
    return { deps, saved }
  }
  const update = (patch: Record<string, unknown>) => ({ contentItemId: 'c1', expectedUpdatedAt: 7, patch })

  it('cannot schedule an item that is still waiting for the client', async () => {
    const { deps, saved } = staffDeps(contentItem())
    const result = await updateContentItem(deps, update({ status: 'scheduled' }))
    expect(result).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
    expect(saved).toHaveLength(0)
  })

  it('cannot mark an item approved', async () => {
    const { deps } = staffDeps(contentItem({ status: 'draft' }))
    const result = await updateContentItem(deps, update({ status: 'approved' }))
    expect(result).toMatchObject({ ok: false, error: { message: 'Only the client can approve or ask for changes.' } })
  })

  it('sends approved work back to draft when its text is edited', async () => {
    const { deps, saved } = staffDeps(contentItem({ status: 'approved' }))
    const result = await updateContentItem(deps, update({ title: 'New title', status: 'approved' }))
    expect(result.ok).toBe(true)
    expect(saved[0]).toMatchObject({ title: 'New title', status: 'draft' })
  })

  it('lets approved work be scheduled', async () => {
    const { deps } = staffDeps(contentItem({ status: 'approved' }))
    expect((await updateContentItem(deps, update({ status: 'scheduled' }))).ok).toBe(true)
  })
})
