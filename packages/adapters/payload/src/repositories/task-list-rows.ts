import type { TaskRecord } from '@ops/module-work'
import type { StageCategory } from '@ops/platform'
import type { PayloadRequest, Where } from 'payload'
import { listTaskPage, type TaskPageQuery } from './task-repository'
import { stageIdsIn, taskWorkflows } from './task-queue-store'

export type TaskListRow = TaskRecord & { readonly stageCategory: StageCategory | null }

export interface TaskRowsQuery extends TaskPageQuery {
  readonly stageCategories?: readonly StageCategory[]
}

// One task page with each row's stage category; the workflows are read once, not per row.
export async function listTaskRows(
  req: PayloadRequest,
  query: TaskRowsQuery,
): Promise<{ readonly records: readonly TaskListRow[]; readonly total: number }> {
  const workflows = await taskWorkflows(req)
  const { stageCategories, ...page } = query
  const where: Where =
    stageCategories === undefined
      ? page.where
      : { and: [page.where, { stageId: { in: stageIdsIn(workflows, stageCategories) } }] }
  const found = await listTaskPage(req, { ...page, where })
  const categories = new Map(
    workflows.flatMap((workflow) => workflow.stages.map((stage) => [stage.id, stage.category])),
  )
  return {
    records: found.records.map((record) => ({ ...record, stageCategory: categories.get(record.stageId) ?? null })),
    total: found.total,
  }
}
