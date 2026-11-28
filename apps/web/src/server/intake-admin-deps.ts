import { createIntakeAdminRepository } from '@ops/adapter-payload'
import { randomServerKey, type IntakeAdminDeps } from '@ops/module-intake'
import { getRequestContext, type RequestContext } from './container'
import { loadIntakeTargets } from './queries/settings/intake-targets'

/** Per-request intake administration dependencies; `withTargets` adds the lead fields an answer may fill. */
export async function intakeAdminDeps(requestContext?: RequestContext, withTargets = false): Promise<IntakeAdminDeps> {
  const { req, actor } = requestContext ?? (await getRequestContext())
  const base = { actor, repo: createIntakeAdminRepository(req), newServerKey: randomServerKey }
  if (!withTargets) return base
  return { ...base, allowedTargets: new Set((await loadIntakeTargets()).map((target) => target.value)) }
}
