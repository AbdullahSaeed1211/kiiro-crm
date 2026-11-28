import { domainError, err, invalidInput, ok, type Result } from '@ops/kernel'
import { isManagerUp } from '@ops/platform'
import type { z } from 'zod'
import { rankGuides, type MatchedGuide } from './match'
import type {
  GuideAppliesTo,
  GuideAuditEvent,
  GuideDeps,
  GuideRecord,
  GuideSummary,
  GuideTaskFacts,
  GuideWrite,
} from './ports'
import type { guideAppliesToSchema } from './schema'
import {
  archiveGuideSchema,
  createGuideSchema,
  GUIDE_HISTORY_MAX,
  listGuidesSchema,
  matchGuidesSchema,
  restoreGuideSchema,
  revertGuideSchema,
  updateGuideSchema,
} from './schema'

/** History carries version numbers only, to keep reads lean. */
export type GuideView = Omit<GuideRecord, 'history'> & { readonly history: readonly number[] }

type Fail = 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION'
const fail = (code: Fail, message: string) => err(domainError(code, message))
const STALE = 'Guide was changed by someone else. Reload and try again.'
const ACTIVE_ONLY = 'An active account is required.'
const STATUS_ADMIN = 'Only owners and managers can activate or archive guides.'

const view = ({ history, ...guide }: GuideRecord): GuideView => ({
  ...guide,
  history: history.map((entry) => entry.version),
})

const appliesTo = (input: z.output<typeof guideAppliesToSchema>): GuideAppliesTo => ({
  recordType: input.recordType ?? null,
  projectId: input.projectId ?? null,
  groupId: input.groupId ?? null,
  keywords: [...new Set(input.keywords)],
})

function parse<S extends z.ZodType>(schema: S, input: unknown, message: string): Result<z.output<S>> {
  const parsed = schema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err(invalidInput(message, parsed.error.issues))
}

const writeOf = (guide: GuideRecord): GuideWrite => ({
  title: guide.title,
  body: guide.body,
  appliesTo: guide.appliesTo,
  status: guide.status,
  version: guide.version,
  history: guide.history,
  updatedById: guide.updatedById,
})

// Pushes the current content into history (newest first, capped) and bumps the version.
function nextVersion(deps: GuideDeps, current: GuideRecord, content: Pick<GuideWrite, 'title' | 'body'>): GuideWrite {
  const previous = {
    version: current.version,
    title: current.title,
    body: current.body,
    editedById: current.updatedById,
    editedAt: current.updatedAt,
  }
  return {
    ...writeOf(current),
    ...content,
    version: current.version + 1,
    history: [previous, ...current.history].slice(0, GUIDE_HISTORY_MAX),
    updatedById: deps.actor.id,
  }
}

async function saved(
  deps: GuideDeps,
  write: Promise<GuideRecord | undefined>,
  verb: GuideAuditEvent['verb'],
): Promise<Result<GuideView>> {
  const guide = await write
  if (guide === undefined) return fail('CONFLICT', STALE)
  await deps.audit({ verb, guideId: guide.id, title: guide.title, version: guide.version })
  return ok(view(guide))
}

async function current(deps: GuideDeps, id: string, expectedUpdatedAt?: number): Promise<Result<GuideRecord>> {
  const guide = await deps.repo.get(id)
  if (guide === undefined) return fail('NOT_FOUND', 'Guide not found.')
  if (expectedUpdatedAt !== undefined && guide.updatedAt !== expectedUpdatedAt) return fail('CONFLICT', STALE)
  return ok(guide)
}

/** Any active member may write a guide; only owners and managers choose a status other than draft. */
export async function createGuide(deps: GuideDeps, input: unknown): Promise<Result<GuideView>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const parsed = parse(createGuideSchema, input, 'Guide details are invalid.')
  if (!parsed.ok) return parsed
  const { status = 'draft', ...data } = parsed.value
  if (status !== 'draft' && !isManagerUp(deps.actor)) return fail('FORBIDDEN', STATUS_ADMIN)
  const write: GuideWrite = {
    title: data.title,
    body: data.body,
    appliesTo: appliesTo(data.appliesTo),
    status,
    version: 1,
    history: [],
    updatedById: deps.actor.id,
  }
  return saved(deps, deps.repo.create(write), 'guide.created')
}

/** Content edits bump the version and keep the previous one; a status change alone does not. */
export async function updateGuide(deps: GuideDeps, input: unknown): Promise<Result<GuideView>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const parsed = parse(updateGuideSchema, input, 'Guide changes are invalid.')
  if (!parsed.ok) return parsed
  const { guideId, expectedUpdatedAt, patch } = parsed.value
  if (patch.status !== undefined && !isManagerUp(deps.actor)) return fail('FORBIDDEN', STATUS_ADMIN)
  const found = await current(deps, guideId, expectedUpdatedAt)
  if (!found.ok) return found
  if (found.value.status === 'archived') return fail('CONFLICT', 'Guide is archived. Restore it first.')
  return saved(deps, deps.repo.update(guideId, expectedUpdatedAt, patched(deps, found.value, patch)), 'guide.updated')
}

function patched(deps: GuideDeps, guide: GuideRecord, patch: z.output<typeof updateGuideSchema>['patch']): GuideWrite {
  const { title = guide.title, body = guide.body } = patch
  const content = patch.title !== undefined || patch.body !== undefined || patch.appliesTo !== undefined
  const base = content ? nextVersion(deps, guide, { title, body }) : { ...writeOf(guide), updatedById: deps.actor.id }
  return {
    ...base,
    ...(patch.appliesTo === undefined ? {} : { appliesTo: appliesTo(patch.appliesTo) }),
    ...(patch.status === undefined ? {} : { status: patch.status }),
  }
}

/** Restores a history entry's title and body as a new version; the replaced content stays in history. */
export async function revertGuide(deps: GuideDeps, input: unknown): Promise<Result<GuideView>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const parsed = parse(revertGuideSchema, input, 'Choose a version to restore.')
  if (!parsed.ok) return parsed
  const { guideId, version, expectedUpdatedAt } = parsed.value
  const found = await current(deps, guideId, expectedUpdatedAt)
  if (!found.ok) return found
  const guide = found.value
  if (guide.status === 'archived') return fail('CONFLICT', 'Guide is archived. Restore it first.')
  const entry = guide.history.find((item) => item.version === version)
  if (entry === undefined) return fail('NOT_FOUND', `Version ${String(version)} is not in this guide's history.`)
  const write = nextVersion(deps, guide, { title: entry.title, body: entry.body })
  return saved(deps, deps.repo.update(guideId, expectedUpdatedAt, write), 'guide.reverted')
}

async function setStatus(
  deps: GuideDeps,
  input: { guideId: string; expectedUpdatedAt?: number | undefined },
  status: 'archived' | 'active',
): Promise<Result<GuideView>> {
  if (!deps.actor.active || !isManagerUp(deps.actor)) return fail('FORBIDDEN', STATUS_ADMIN)
  const found = await current(deps, input.guideId, input.expectedUpdatedAt)
  if (!found.ok) return found
  const guide = found.value
  if ((status === 'archived') === (guide.status === 'archived'))
    return fail('CONFLICT', status === 'archived' ? 'Guide is already archived.' : 'Guide is not archived.')
  const write: GuideWrite = { ...writeOf(guide), status, updatedById: deps.actor.id }
  const verb = status === 'archived' ? 'guide.archived' : 'guide.restored'
  return saved(deps, deps.repo.update(guide.id, guide.updatedAt, write), verb)
}

/** Archive instead of delete: the guide leaves matching but keeps its history. */
export async function archiveGuide(deps: GuideDeps, input: unknown): Promise<Result<GuideView>> {
  const parsed = parse(archiveGuideSchema, input, 'Choose a guide to archive.')
  return parsed.ok ? setStatus(deps, parsed.value, 'archived') : parsed
}

/** Brings an archived guide back as active; owners and managers only. */
export async function restoreGuide(deps: GuideDeps, input: unknown): Promise<Result<GuideView>> {
  const parsed = parse(restoreGuideSchema, input, 'Choose a guide to restore.')
  return parsed.ok ? setStatus(deps, parsed.value, 'active') : parsed
}

/** Guides without bodies, newest first; archived ones only when asked for. */
export async function listGuides(deps: GuideDeps, input: unknown): Promise<Result<readonly GuideSummary[]>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const parsed = parse(listGuidesSchema, input, 'Guide filters are invalid.')
  if (!parsed.ok) return parsed
  const { q, recordType, status, limit } = parsed.value
  return ok(
    await deps.repo.list({
      limit,
      ...(q === undefined || q === '' ? {} : { q }),
      ...(recordType === undefined ? {} : { recordType }),
      ...(status === undefined ? {} : { status }),
    }),
  )
}

/** One guide with its body; history lists prior version numbers. */
export async function getGuide(deps: GuideDeps, guideId: string): Promise<Result<GuideView>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const found = await current(deps, guideId)
  return found.ok ? ok(view(found.value)) : found
}

/** Up to three active guides for a task the actor can see; a hidden task reads as not found. */
export async function matchGuidesForTask(
  deps: GuideDeps,
  input: unknown,
): Promise<Result<{ readonly guides: readonly MatchedGuide[] }>> {
  if (!deps.actor.active) return fail('FORBIDDEN', ACTIVE_ONLY)
  const parsed = parse(matchGuidesSchema, input, 'Choose a task.')
  if (!parsed.ok) return parsed
  const task = await deps.repo.taskFacts(parsed.value.taskId)
  if (task === undefined) return fail('NOT_FOUND', 'Task not found.')
  return ok({ guides: await guidesForTask(deps, task) })
}

/** The ranked active guides for task facts the caller already read with its access. */
export async function guidesForTask(
  deps: Pick<GuideDeps, 'repo'>,
  task: GuideTaskFacts,
): Promise<readonly MatchedGuide[]> {
  return rankGuides(task, await deps.repo.matchCandidates(task))
}
