import { domainError, err, ok, type Result } from '@ops/kernel'
import { claimTaskSchema, finishTaskSchema, releaseTaskSchema } from '@ops/module-work'
import type { ApiContract } from './contract-types'

const leaseBody = claimTaskSchema.omit({ taskId: true })

// The agent work queue (spec §12.3): find, claim, keep and hand back tasks.
export const QUEUE_CONTRACTS = {
  'tasks.queue': {
    method: 'GET',
    path: '/api/v1/tasks/queue',
    summary: 'Tasks you can claim now: unassigned or lease lapsed, unblocked, best first. Returns { tasks, total }.',
    query: [
      { name: 'limit', description: '1 to 20, 5 by default.' },
      { name: 'projectId', description: 'Only tasks in this project.' },
      { name: 'groupId', description: 'Only tasks in this group.' },
      { name: 'minPriority', description: 'none, low, medium, high or urgent; this priority or higher.' },
    ],
    success: 200,
  },
  'tasks.claim': {
    method: 'POST',
    path: '/api/v1/tasks/:id/claim',
    summary:
      'Take a queue task under a lease (seconds, 1800 by default); 409 when someone else holds it. Also returns guides and the latest 5 notes, each { status: ok|error, items }.',
    body: leaseBody,
    success: 200,
  },
  'tasks.heartbeat': {
    method: 'POST',
    path: '/api/v1/tasks/:id/heartbeat',
    summary: 'Extend your lease on a task you hold.',
    body: leaseBody,
    success: 200,
  },
  'tasks.complete': {
    method: 'POST',
    path: '/api/v1/tasks/:id/complete',
    summary:
      'Move a task to its done stage, with an optional note (a comment) and minutes (time today, UTC), all or nothing. Returns { id, completedAt, updatedAt, noteId?, timeId? }; a retry by the same caller with the same note returns alreadyDone: true.',
    body: finishTaskSchema.omit({ taskId: true }),
    success: 200,
  },
  'tasks.release': {
    method: 'POST',
    path: '/api/v1/tasks/:id/release',
    summary: 'Hand a claimed task back to the queue with a reason; the holder, or a manager.',
    body: releaseTaskSchema.omit({ taskId: true }),
    success: 200,
  },
} as const satisfies Readonly<Record<string, ApiContract>>

// Claim and heartbeat accept an empty body; the command validates what is sent.
export async function optionalJson(request: Request): Promise<Result<Readonly<Record<string, unknown>>>> {
  const text = await request.text()
  if (text.trim() === '') return ok({})
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null && !Array.isArray(value))
      return ok(value as Record<string, unknown>)
  } catch {
    // Falls through to the same answer as a non-object body.
  }
  return err(domainError('VALIDATION', 'Send a JSON object request body.'))
}
