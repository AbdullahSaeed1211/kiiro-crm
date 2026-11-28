import type { TaskClaimWrite } from '@ops/module-work'
import type { Payload, PayloadRequest } from 'payload'
import {
  activityRows,
  deliverActivityWebhooks,
  GUARD,
  transitionRow,
  type Binding,
  type Statement,
} from './task-claim-history'

export function bindingOf(payload: Payload): Binding {
  const client: unknown = Reflect.get(payload.db, 'client')
  if (typeof client !== 'object' || client === null || !('prepare' in client && 'batch' in client))
    throw new Error('Task claims require a D1 batch binding')
  return client as Binding
}

function columnsOf(write: TaskClaimWrite): [string, unknown][] {
  const columns: [string, unknown][] = [
    ['claimed_at', write.claimedAt],
    ['lease_expires_at', write.leaseExpiresAt],
  ]
  if (write.holder !== undefined) {
    columns.push(['primary_assignee_id', write.holder.primaryAssigneeId])
    columns.push(['collaborator_ids', JSON.stringify(write.holder.collaboratorIds)])
    columns.push(['assigned_by_id', write.holder.assignedById])
  }
  if (write.stage !== undefined) {
    columns.push(['stage_id', write.stage.toStageId])
    columns.push(['stage_entered_at', write.stage.stageEnteredAt])
  }
  return columns
}

// Legacy `assignees` rows mirror the responsible person and collaborators (AGENTS.md pitfall: persist them together).
function assigneeRows(db: Binding, write: TaskClaimWrite, expected: string): Statement[] {
  const holder = write.holder
  if (holder === undefined) return []
  const ids = [...(holder.primaryAssigneeId === null ? [] : [holder.primaryAssigneeId]), ...holder.collaboratorIds]
  const remove = db
    .prepare(`DELETE FROM tasks_rels WHERE parent_id = ? AND path = 'assignees' AND ${GUARD}`)
    .bind(write.taskId, write.taskId, expected)
  const add = ids.map((id, index) =>
    db
      .prepare(`INSERT INTO tasks_rels ("order", parent_id, path, users_id) SELECT ?, ?, 'assignees', ? WHERE ${GUARD}`)
      .bind(index + 1, write.taskId, id, write.taskId, expected),
  )
  return [remove, ...add]
}

function rowUpdate(db: Binding, write: TaskClaimWrite, versions: { expected: string; next: string }): Statement {
  const columns = columnsOf(write)
  const assignments = [...columns.map(([name]) => '"' + name + '" = ?'), '"updated_at" = ?'].join(', ')
  return db
    .prepare(`UPDATE tasks SET ${assignments} WHERE id = ? AND updated_at = ? AND deleted_at IS NULL`)
    .bind(...columns.map(([, value]) => value), versions.next, write.taskId, versions.expected)
}

/**
 * One D1 batch (a transaction) holds the responsibility rows, the stage transition, the activity entries and finally
 * the compare-and-set row update; every statement checks the expected version, so a lost race writes nothing.
 */
export async function saveTaskClaim(
  req: PayloadRequest,
  write: TaskClaimWrite,
): Promise<{ readonly updatedAt: number } | undefined> {
  const db = bindingOf(req.payload)
  const expected = new Date(write.expectedUpdatedAt).toISOString()
  const updatedAt = Math.max(Date.now(), write.expectedUpdatedAt + 1)
  const activity = activityRows(db, write, expected)
  const results = await db.batch([
    ...assigneeRows(db, write, expected),
    ...transitionRow(db, write, expected),
    ...activity.statements,
    rowUpdate(db, write, { expected, next: new Date(updatedAt).toISOString() }),
  ])
  if ((results.at(-1)?.meta.changes ?? 0) === 0) return undefined
  await deliverActivityWebhooks(req, { taskId: write.taskId, rows: activity.rows })
  return { updatedAt }
}
