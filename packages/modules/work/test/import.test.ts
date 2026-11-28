import { asId, ok } from '@ops/kernel'
import type { Workflow } from '@ops/platform'
import { describe, expect, it } from 'vitest'
import { importWorkRecords } from '../src/commands/import'
import type { WorkImportLookups } from '../src/commands/import-resolve'
import type { TaskDraft, WorkRepository } from '../src/ports/work'
import { actor, createMemoryRepo, depsFor, project, task } from './memory-work'

const workflow: Workflow = {
  id: asId('workflow'),
  recordType: 'task',
  name: 'Tasks',
  defaultStageId: asId('open'),
  stages: [
    { id: asId('open'), name: 'Open', category: 'open', color: 'blue', position: 0 },
    { id: asId('review'), name: 'Review', category: 'active', color: 'amber', position: 1 },
  ],
}

const lookups: WorkImportLookups = {
  people: [
    { id: asId('ada'), name: 'Ada Lovelace', email: 'ada@acme.example.test', active: true },
    { id: asId('sam1'), name: 'Sam Lee', email: 'sam1@acme.example.test', active: true },
    { id: asId('sam2'), name: 'Sam Lee', email: 'sam2@acme.example.test', active: true },
  ],
  organizations: [],
}

function fixture() {
  const drafts: TaskDraft[] = []
  const moves: { taskId: string; toStageId: string }[] = []
  const repo = {
    ...createMemoryRepo(),
    loadDefaultWorkflow: () => Promise.resolve(ok(workflow)),
    loadWorkflow: () => Promise.resolve(workflow),
    listProjects: () =>
      Promise.resolve([
        project('p1', { name: 'Launch' }),
        project('p2', { name: 'Twin' }),
        project('p3', { name: 'twin' }),
      ]),
    createTask: (draft: TaskDraft) => {
      drafts.push(draft)
      return Promise.resolve(ok(task(`t${String(drafts.length)}`, { stageId: asId('open'), updatedAt: 5 })))
    },
    getTask: (id: string) =>
      Promise.resolve(task(id, { stageId: asId('open'), workflowId: workflow.id, updatedAt: 5 })),
    saveTaskMove: (move: { taskId: string; toStageId: string }) => {
      moves.push({ taskId: move.taskId, toStageId: move.toStageId })
      return Promise.resolve(task(move.taskId, { stageId: asId(move.toStageId) }))
    },
  } as unknown as WorkRepository
  return { drafts, moves, deps: depsFor({ repo, actor: actor('manager', 'manager') }) }
}

describe('importWorkRecords tasks', () => {
  // A name that matches two records must never resolve to one of them.
  it('reports an ambiguous project and an ambiguous assignee instead of picking one', async () => {
    const { deps, drafts } = fixture()
    const csv = 'title,project\nA,Twin\n'
    const byProject = await importWorkRecords(deps, lookups, { type: 'task', csv })
    expect(byProject.ok && byProject.value.errors[0]?.message).toContain('matches 2 records')
    const bySam = await importWorkRecords(deps, lookups, { type: 'task', csv: 'title,assignee\nB,Sam Lee\n' })
    expect(bySam.ok && bySam.value.errors[0]?.message).toContain('matches 2 people')
    expect(drafts).toHaveLength(0)
  })

  it('resolves project and assignee case-insensitively and writes both on the task', async () => {
    const { deps, drafts } = fixture()
    const csv = 'title,project,assignee,dueAt\nA,launch,ADA@acme.example.test,2026-12-01\n'
    const result = await importWorkRecords(deps, lookups, { type: 'task', csv })
    expect(result.ok && result.value.created).toBe(1)
    expect(drafts[0]).toMatchObject({ projectId: 'p1', assigneeIds: ['ada'], dueAt: Date.UTC(2026, 11, 1) })
  })

  // The stage is a second write after create; losing it would leave every task in the default stage.
  it('moves a task to the named stage', async () => {
    const { deps, moves } = fixture()
    const result = await importWorkRecords(deps, lookups, { type: 'task', csv: 'title,stage\nA,review\n' })
    expect(result.ok && result.value.created).toBe(1)
    expect(moves).toEqual([{ taskId: 't1', toStageId: 'review' }])
  })

  it('saves nothing in a dry run but reports every bad row', async () => {
    const { deps, drafts, moves } = fixture()
    const csv = 'title,stage,dueAt\nA,review,2026-12-01\nB,nowhere,\nC,,2026-02-31\n'
    const result = await importWorkRecords(deps, lookups, { type: 'task', csv, dryRun: true })
    expect(result.ok && [result.value.created, result.value.errors.map((error) => error.row)]).toEqual([1, [2, 3]])
    expect(drafts).toHaveLength(0)
    expect(moves).toHaveLength(0)
  })

  it('skips a repeated task and refuses staff', async () => {
    const { deps } = fixture()
    const csv = 'title\nA\na\n'
    const result = await importWorkRecords(deps, lookups, { type: 'task', csv })
    expect(result.ok && [result.value.created, result.value.skipped]).toEqual([1, 1])
    const staff = await importWorkRecords({ ...deps, actor: actor('staff') }, lookups, { type: 'task', csv })
    expect(staff.ok ? undefined : staff.error.code).toBe('FORBIDDEN')
  })
})
