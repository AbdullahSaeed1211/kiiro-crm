import { asId, createJsonLogger, type Id } from '@ops/kernel'
import type { TaskCompletionRecord, TaskCompletionWrite } from '@ops/module-work'
import type { PayloadRequest } from 'payload'
import { notifyCommentMentions } from '../collaboration/comments'
import { parseMentions } from '../collaboration/mentions'
import { activityRows, deliverActivityWebhooks, GUARD, transitionRow, type Statement } from './task-claim-history'
import { bindingOf } from './task-claim-write'

const logger = createJsonLogger()

const COMMENT_SQL =
  'INSERT INTO comments (id, record_type, record_id, author_id, body, mentions) ' +
  `SELECT ?, 'task', ?, ?, ?, ? WHERE ${GUARD}`

const TIME_SQL = `INSERT INTO time_entries (id, task_id, user_id, minutes, day) SELECT ?, ?, ?, ?, ? WHERE ${GUARD}`

// Finishing a task ends the caller's focus on it.
const FOCUS_SQL = `DELETE FROM current_focus WHERE user_id = ? AND task_id = ? AND ${GUARD}`

const DONE_SQL =
  'UPDATE tasks SET stage_id = ?, stage_entered_at = ?, completed_at = ?, claimed_at = NULL, lease_expires_at = NULL, ' +
  'updated_at = ? WHERE id = ? AND updated_at = ? AND deleted_at IS NULL'

const LAST_SQL =
  "SELECT a.actor_id, a.occurred_at, json_extract(a.data, '$.noteId') AS note_id, " +
  "json_extract(a.data, '$.timeId') AS time_id, c.body AS note_body FROM activity a " +
  "LEFT JOIN comments c ON c.id = json_extract(a.data, '$.noteId') " +
  "WHERE a.record_type = 'task' AND a.record_id = ? AND a.verb = 'task.completed' ORDER BY a.occurred_at DESC LIMIT 1"

interface Row {
  readonly actor_id: string | null
  readonly occurred_at: number
  readonly note_id: string | null
  readonly time_id: string | null
  readonly note_body: string | null
}

interface FirstStatement {
  bind(...values: readonly unknown[]): { first<T>(): Promise<T | null> }
}

function extraRows(req: PayloadRequest, write: TaskCompletionWrite, expected: string): Statement[] {
  const db = bindingOf(req.payload)
  const guard = [write.taskId, expected]
  const { note, time } = write
  return [
    ...(note === undefined
      ? []
      : [
          db
            .prepare(COMMENT_SQL)
            .bind(note.id, write.taskId, write.actorId, note.body, JSON.stringify(parseMentions(note.body)), ...guard),
        ]),
    ...(time === undefined
      ? []
      : [db.prepare(TIME_SQL).bind(time.id, write.taskId, write.actorId, time.minutes, time.day, ...guard)]),
    db.prepare(FOCUS_SQL).bind(write.actorId, write.taskId, ...guard),
  ]
}

async function notifyMentions(req: PayloadRequest, write: TaskCompletionWrite): Promise<void> {
  if (write.note === undefined) return
  try {
    const comment = { ...write.note, recordType: 'task', recordId: write.taskId, authorId: write.actorId }
    await notifyCommentMentions(req, comment)
  } catch (error) {
    logger.warn('task.completion_mentions_failed', {
      taskId: write.taskId,
      message: error instanceof Error ? error.message : 'error',
    })
  }
}

/**
 * One D1 batch (a transaction): transition, activity, note, time entry and focus rows are guarded by the expected
 * version and the compare-and-set update runs last, so a lost race or any failing statement writes nothing.
 */
export async function saveTaskCompletion(
  req: PayloadRequest,
  write: TaskCompletionWrite,
): Promise<{ readonly updatedAt: number } | undefined> {
  const db = bindingOf(req.payload)
  const expected = new Date(write.expectedUpdatedAt).toISOString()
  const updatedAt = Math.max(Date.now(), write.expectedUpdatedAt + 1)
  const activity = activityRows(db, write, expected)
  const done = db
    .prepare(DONE_SQL)
    .bind(
      write.stage.toStageId,
      write.stage.stageEnteredAt,
      write.completedAt,
      new Date(updatedAt).toISOString(),
      write.taskId,
      expected,
    )
  const results = await db.batch([
    ...transitionRow(db, write, expected),
    ...activity.statements,
    ...extraRows(req, write, expected),
    done,
  ])
  if ((results.at(-1)?.meta.changes ?? 0) === 0) return undefined
  await Promise.all([
    deliverActivityWebhooks(req, { taskId: write.taskId, rows: activity.rows }),
    notifyMentions(req, write),
  ])
  return { updatedAt }
}

const idOrNull = (value: string | null): Id | null => (value === null ? null : asId(value))

/** The latest completion entry of a task with the note it wrote, in one read. */
export async function lastCompletion(req: PayloadRequest, taskId: Id): Promise<TaskCompletionRecord | undefined> {
  const db = bindingOf(req.payload) as unknown as { prepare(sql: string): FirstStatement }
  const row = await db.prepare(LAST_SQL).bind(taskId).first<Row>()
  if (row === null) return undefined
  return {
    actorId: idOrNull(row.actor_id),
    completedAt: row.occurred_at,
    noteId: idOrNull(row.note_id),
    noteBody: row.note_body,
    timeId: idOrNull(row.time_id),
  }
}
