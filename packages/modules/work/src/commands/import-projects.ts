import type { Id } from '@ops/kernel'
import type { WorkDeps } from '../ports/work'
import { createProjectSchema } from '../schema'
import { createProject } from './projects'
import {
  cell,
  dayCell,
  firstIssue,
  lower,
  oneByName,
  optionally,
  personId,
  type Cells,
  type Part,
  type RowOutcome,
  type WorkImportLookups,
} from './import-resolve'

export const PROJECT_COLUMNS = [
  'name',
  'description',
  'organization',
  'owner',
  'members',
  'startAt',
  'targetEndAt',
] as const

interface ProjectContext {
  readonly deps: WorkDeps
  readonly lookups: WorkImportLookups
  readonly dryRun: boolean
  readonly seen: Set<string>
}

/** Members are written in one cell separated by semicolons; every one must resolve. */
function memberIds(ctx: ProjectContext, raw: string | undefined): Part<readonly Id[] | undefined> {
  if (raw === undefined) return { value: undefined }
  const ids = new Set<Id>()
  for (const entry of raw.split(';').filter((part) => part.trim() !== '')) {
    const member = personId(ctx.lookups.people, entry.trim(), 'member')
    if ('error' in member) return member
    ids.add(member.value)
  }
  return { value: [...ids] }
}

function projectInput(ctx: ProjectContext, cells: Cells): Part<Record<string, unknown>> {
  const { people, organizations } = ctx.lookups
  const organization = optionally(cell(cells, 'organization'), (name) => oneByName(organizations, name, 'organization'))
  if ('error' in organization) return organization
  const owner = optionally(cell(cells, 'owner'), (value) => personId(people, value, 'owner'))
  if ('error' in owner) return owner
  const members = memberIds(ctx, cell(cells, 'members'))
  if ('error' in members) return members
  const startAt = dayCell(cells, 'startAt')
  if ('error' in startAt) return startAt
  const targetEndAt = dayCell(cells, 'targetEndAt')
  if ('error' in targetEndAt) return targetEndAt
  return {
    value: {
      name: cell(cells, 'name'),
      description: cell(cells, 'description'),
      organizationId: organization.value?.id,
      ownerId: owner.value,
      memberIds: members.value,
      startAt: startAt.value,
      targetEndAt: targetEndAt.value,
    },
  }
}

async function importProject(ctx: ProjectContext, cells: Cells): Promise<RowOutcome> {
  const input = projectInput(ctx, cells)
  if ('error' in input) return input
  const parsed = createProjectSchema.safeParse(input.value)
  if (!parsed.success) return { error: firstIssue(parsed.error) }
  const key = lower(parsed.data.name)
  if (ctx.seen.has(key)) return 'skipped'
  if (!ctx.dryRun) {
    const created = await createProject(ctx.deps, input.value)
    if (!created.ok) return { error: created.error.message }
  }
  ctx.seen.add(key)
  return 'created'
}

/** A project is skipped when one of that name already exists, as an organization is. */
export async function projectImporter(deps: WorkDeps, lookups: WorkImportLookups, dryRun: boolean) {
  const projects = await deps.repo.listProjects()
  const ctx: ProjectContext = { deps, lookups, dryRun, seen: new Set(projects.map((project) => lower(project.name))) }
  return (cells: Cells) => importProject(ctx, cells)
}
