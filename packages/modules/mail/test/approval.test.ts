import { expect, it } from 'vitest'
import { decideSend } from '../src'
import type { ApprovalStore, DecisionRecord, EmailMessage } from '../src'

const waiting: EmailMessage = {
  id: 'm1',
  direction: 'outbound',
  record: { type: 'lead', id: 'lead-1' },
  messageId: 'queued-1',
  from: 'agent@example.test',
  to: ['buyer@acme.example.test'],
  cc: [],
  subject: 'Quote',
  textBody: 'Hello',
  attachmentIds: [],
  status: 'pending_approval',
  occurredAt: 1,
}

/** Stores one waiting message; the first decision flips it, as the guarded UPDATE does. */
function memoryApprovals(failActivity = false) {
  let status: EmailMessage['status'] = 'pending_approval'
  const activity: DecisionRecord[] = []
  const store: ApprovalStore = {
    decidePending: (write) => {
      if (status !== 'pending_approval') return Promise.resolve(undefined)
      status = write.status
      return Promise.resolve({ ...waiting, status, decidedBy: write.by, decidedAt: write.at })
    },
    recordDecision: (input) => {
      if (failActivity) return Promise.reject(new Error('activity store down'))
      activity.push(input)
      return Promise.resolve()
    },
  }
  return { store, activity }
}

const deps = (store: ApprovalStore, errors: unknown[] = []) => ({
  store,
  now: 100,
  onActivityError: (error: unknown) => {
    errors.push(error)
  },
})

it('lets only the first of two simultaneous approvals through and records one decision', async () => {
  const { store, activity } = memoryApprovals()
  const [first, second] = await Promise.all([
    decideSend(deps(store), { id: 'm1', decision: 'approve', by: 'owner-1' }),
    decideSend(deps(store), { id: 'm1', decision: 'approve', by: 'manager-1' }),
  ])
  expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1)
  const lost = first.ok ? second : first
  expect(!lost.ok && lost.error.code).toBe('CONFLICT')
  expect(activity).toHaveLength(1)
})

it('refuses to decide a message twice, whichever way the first decision went', async () => {
  const { store } = memoryApprovals()
  expect((await decideSend(deps(store), { id: 'm1', decision: 'reject', by: 'owner-1', reason: 'No' })).ok).toBe(true)
  const again = await decideSend(deps(store), { id: 'm1', decision: 'approve', by: 'owner-1' })
  expect(!again.ok && again.error.code).toBe('CONFLICT')
})

it('writes who decided, when and why to the record activity', async () => {
  const { store, activity } = memoryApprovals()
  await decideSend(deps(store), { id: 'm1', decision: 'reject', by: 'owner-1', reason: 'Wrong buyer' })
  expect(activity).toEqual([
    expect.objectContaining({
      record: { type: 'lead', id: 'lead-1' },
      decision: 'reject',
      by: 'owner-1',
      at: 100,
      reason: 'Wrong buyer',
    }),
  ])
})

it('keeps the decision when the activity write fails and reports the failure', async () => {
  const { store } = memoryApprovals(true)
  const errors: unknown[] = []
  const result = await decideSend(deps(store, errors), { id: 'm1', decision: 'approve', by: 'owner-1' })
  expect(result.ok).toBe(true)
  expect(errors).toHaveLength(1)
})
