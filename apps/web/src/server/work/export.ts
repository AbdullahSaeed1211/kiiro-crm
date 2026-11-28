import { formatCsv } from '@ops/module-crm'
import { projectExportTable, taskExportTable, type ProjectRecord, type WorkExportLookups } from '@ops/module-work'
import type { ProductContext } from '../auth/context'
import { crmDeps, workCommandDeps } from '../container'
import { loadPeople } from '../people'
import { loadWorkflowStages } from '../queries/workflow-stages'

interface Scope {
  readonly type: 'task' | 'project'
  readonly personIds: readonly string[]
  readonly projects: readonly ProjectRecord[]
}

async function lookupsFor(context: ProductContext, scope: Scope): Promise<WorkExportLookups> {
  const [people, organizations, stages] = await Promise.all([
    loadPeople(context, scope.personIds),
    crmDeps(context).then((deps) => deps.repo.list('organization')),
    loadWorkflowStages(context, scope.type),
  ])
  return {
    people: new Map([...people].map(([id, person]) => [id, person.name])),
    organizations: new Map(organizations.map((row) => [row.id, row.name])),
    projects: new Map(scope.projects.map((project) => [project.id, project.name])),
    stages: new Map([...stages.stages].map(([id, stage]) => [id, stage.name])),
  }
}

/** Every unarchived task the actor may read, as CSV text. */
export async function exportTasksCsv(context: ProductContext): Promise<string> {
  const { repo } = await workCommandDeps(context)
  const [tasks, projects] = await Promise.all([repo.listTasks(), repo.listProjects()])
  const personIds = tasks.flatMap((task) => task.assigneeIds)
  return formatCsv(taskExportTable(tasks, await lookupsFor(context, { type: 'task', personIds, projects })))
}

/** Every unarchived project the actor may read, as CSV text. */
export async function exportProjectsCsv(context: ProductContext): Promise<string> {
  const { repo } = await workCommandDeps(context)
  const projects = await repo.listProjects()
  const personIds = projects.flatMap((project) => (project.ownerId === null ? [] : [project.ownerId]))
  return formatCsv(projectExportTable(projects, await lookupsFor(context, { type: 'project', personIds, projects })))
}
