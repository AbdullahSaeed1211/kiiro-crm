import type { ProjectRecord, WorkTaskRecord } from '../ports/work'

/** Names the export shows in place of ids; the caller fills these from what the actor may read. */
export interface WorkExportLookups {
  readonly people: ReadonlyMap<string, string>
  readonly organizations: ReadonlyMap<string, string>
  readonly projects: ReadonlyMap<string, string>
  readonly stages: ReadonlyMap<string, string>
}

const day = (time: number | null): string => (time === null ? '' : new Date(time).toISOString().slice(0, 10))
const named = (map: ReadonlyMap<string, string>, id: string | null | undefined): string =>
  id === null || id === undefined ? '' : (map.get(id) ?? '')

/** The rows of the task CSV: header first, then one row per task. */
export function taskExportTable(tasks: readonly WorkTaskRecord[], lookups: WorkExportLookups): string[][] {
  return [
    ['title', 'stage', 'priority', 'assignees', 'due', 'project', 'created'],
    ...tasks.map((task) => [
      task.title,
      named(lookups.stages, task.stageId),
      task.priority,
      task.assigneeIds
        .map((id) => named(lookups.people, id))
        .filter(Boolean)
        .join('; '),
      day(task.dueAt),
      named(lookups.projects, task.projectId),
      day(task.createdAt),
    ]),
  ]
}

/** The rows of the project CSV: header first, then one row per project. */
export function projectExportTable(projects: readonly ProjectRecord[], lookups: WorkExportLookups): string[][] {
  return [
    ['name', 'organization', 'stage', 'owner', 'start', 'targetEnd', 'created'],
    ...projects.map((project) => [
      project.name,
      named(lookups.organizations, project.organizationId),
      named(lookups.stages, project.stageId),
      named(lookups.people, project.ownerId),
      day(project.startAt),
      day(project.targetEndAt),
      day(project.createdAt),
    ]),
  ]
}
