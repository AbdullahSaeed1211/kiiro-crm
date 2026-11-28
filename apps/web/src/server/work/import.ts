import { createCrmRepository } from '@ops/adapter-payload'
import { asId, type Result } from '@ops/kernel'
import { importWorkRecords, type WorkImportLookups, type WorkImportReport } from '@ops/module-work'
import { workCommandDeps, type RequestContext } from '../container'

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** The workspace's people and organizations, read as the signed-in owner or manager, for resolving names in a file. */
async function loadLookups(context: RequestContext): Promise<WorkImportLookups> {
  const [users, organizations] = await Promise.all([
    context.payload.find({
      collection: 'users',
      pagination: false,
      depth: 0,
      overrideAccess: false,
      req: context.req,
    }),
    createCrmRepository(context.req).list('organization'),
  ])
  return {
    people: users.docs.map((user) => ({
      id: asId(user.id),
      name: text(user.name),
      email: text(user.email),
      active: user.active !== false,
    })),
    organizations: organizations.map((organization) => ({ id: organization.id, name: organization.name })),
  }
}

/** Imports (or, with `dryRun`, only checks) a CSV of tasks or projects. */
export async function importWorkCsv(context: RequestContext, input: unknown): Promise<Result<WorkImportReport>> {
  return importWorkRecords(await workCommandDeps(context), await loadLookups(context), input)
}
