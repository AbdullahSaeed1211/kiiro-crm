import type { Id } from '@ops/kernel'
import type { RecordRef } from './records'

/** One overdue episode of a dated record for a person: ends when it closes, moves to another person or gets a later due date. */
export function overdueDedupeKey(input: { record: RecordRef; dueAt: number; userId: Id }): string {
  const day = new Date(input.dueAt).toISOString().slice(0, 10)
  return `${input.record.type}:${input.record.id}:overdue:${day}:${input.userId}`
}

/** One stalled episode of a record for a person: ends when the record is edited. */
export function stalledDedupeKey(input: { record: RecordRef; updatedAt: number; userId: Id }): string {
  return `${input.record.type}:${input.record.id}:stalled:${String(input.updatedAt)}:${input.userId}`
}
