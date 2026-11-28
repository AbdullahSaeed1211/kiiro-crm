import { describe, expect, it } from 'vitest'
import { target } from '../../src/repositories/jobs/job-targets'

describe('job targets', () => {
  it('reads a task due date stored as epoch milliseconds, so overdue notices can key on it', () => {
    const due = Date.UTC(2026, 10, 20)
    const [row] = target({ id: 'task-1', title: 'Report', dueAt: due, updatedAt: '2026-11-01T10:00:00.000Z' }, 'task')
    expect(row).toMatchObject({ dueAt: due, updatedAt: Date.UTC(2026, 10, 1, 10) })
  })
})
