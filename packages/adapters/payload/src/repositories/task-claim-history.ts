import type { ClaimActivity, TaskClaimWrite } from '@ops/module-work'
import type { PayloadRequest } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { sendActivityWebhooks } from '../hooks/webhooks'
import { createAsSystem } from './local-api'

export interface Statement {
  bind(...values: readonly unknown[]): Statement
}
export interface Binding {
  prepare(sql: string): Statement
  batch(statements: readonly Statement[]): Promise<readonly { readonly meta: { readonly changes: number } }[]>
}

// Rows written in the claim batch, guarded by the task's expected version like the rest of it.
export const GUARD = 'EXISTS (SELECT 1 FROM tasks WHERE id = ? AND updated_at = ? AND deleted_at IS NULL)'

const TRANSITION_SQL =
  'INSERT INTO stage_transitions (id, record_type, record_id, workflow_id, from_stage_id, to_stage_id, from_category, ' +
  `to_category, changed_by_id, changed_at, duration_ms) SELECT ?, 'task', ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${GUARD}`

// A keyed entry that already exists came from an earlier run and is skipped.
const ACTIVITY_SQL =
  'INSERT INTO activity (id, record_type, record_id, verb, actor_id, data, source_key, occurred_at) ' +
  `SELECT ?, 'task', ?, ?, ?, ?, ?, ? WHERE ${GUARD} ON CONFLICT (source_key) DO NOTHING`

export interface ActivityRow {
  readonly id: string
  readonly entry: ClaimActivity
}

export function transitionRow(
  db: Binding,
  write: Pick<TaskClaimWrite, 'taskId' | 'stage'>,
  expected: string,
): Statement[] {
  const transition = write.stage?.transition
  if (transition === undefined) return []
  return [
    db
      .prepare(TRANSITION_SQL)
      .bind(
        crypto.randomUUID(),
        write.taskId,
        transition.workflowId,
        transition.fromStageId,
        transition.toStageId,
        transition.fromCategory,
        transition.toCategory,
        transition.changedBy,
        transition.changedAt,
        transition.durationMs,
        write.taskId,
        expected,
      ),
  ]
}

export function activityRows(db: Binding, write: Pick<TaskClaimWrite, 'taskId' | 'activities'>, expected: string) {
  const rows: ActivityRow[] = write.activities.map((entry) => ({ id: crypto.randomUUID(), entry }))
  const statements = rows.map(({ id, entry }) =>
    db
      .prepare(ACTIVITY_SQL)
      .bind(
        id,
        write.taskId,
        entry.verb,
        entry.actorId,
        JSON.stringify(entry.data),
        entry.sourceKey ?? null,
        entry.occurredAt,
        write.taskId,
        expected,
      ),
  )
  return { rows, statements }
}

// Entries written in the batch skipped Payload, so the activity hook is run here to deliver webhooks as usual.
export async function deliverActivityWebhooks(
  req: PayloadRequest,
  input: { readonly taskId: string; readonly rows: readonly ActivityRow[] },
): Promise<void> {
  const collection = req.payload.collections[COLLECTIONS.activity]?.config
  if (collection === undefined) return
  for (const { id, entry } of input.rows) {
    const doc = {
      id,
      recordType: 'task',
      recordId: input.taskId,
      verb: entry.verb,
      actor: entry.actorId,
      data: entry.data,
      occurredAt: entry.occurredAt,
    }
    await sendActivityWebhooks({ collection, context: {}, data: doc, doc, operation: 'create', previousDoc: {}, req })
  }
}

// Completion writes through Payload, whose activity hook delivers webhooks.
export async function addTaskActivities(
  req: PayloadRequest,
  taskId: string,
  activities: readonly ClaimActivity[],
): Promise<void> {
  for (const { actorId, sourceKey, ...entry } of activities) {
    const data = { recordType: 'task', recordId: taskId, ...entry, actor: actorId }
    await createAsSystem(req, COLLECTIONS.activity, sourceKey === undefined ? data : { ...data, sourceKey })
  }
}
