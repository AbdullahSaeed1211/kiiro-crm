import {
  PRIORITY_WEIGHT,
  type ProjectDraft,
  type ProjectPatch,
  type TaskDatePatch,
  type TaskDraft,
  type TaskPatch,
} from '@ops/module-work'

/** Persisted field name for a patch key, with an optional value conversion. */
type FieldMap = Readonly<Record<string, readonly [field: string, convert?: (value: unknown) => unknown]>>

const DEFAULT_RANK = '000000000001'
const has = (value: object, key: string): boolean => Object.prototype.hasOwnProperty.call(value, key)
const orNull = (value: unknown): unknown => value ?? null
const toList = (value: unknown): unknown[] => [...((value as readonly unknown[] | undefined) ?? [])]

const PROJECT_PATCH_FIELDS: FieldMap = {
  name: ['name'],
  organizationId: ['organization', orNull],
  startAt: ['startAt'],
  targetEndAt: ['targetEndAt'],
  description: ['description'],
  memberIds: ['members', toList],
}
const TASK_PATCH_FIELDS: FieldMap = {
  title: ['title'],
  description: ['description'],
  priority: ['priority'],
  repeat: ['repeat'],
  assigneeIds: ['assignees', toList],
  primaryAssigneeId: ['primaryAssigneeId', orNull],
  collaboratorIds: ['collaboratorIds', toList],
  watcherIds: ['watcherIds', toList],
  assignedById: ['assignedById', orNull],
  blockedReason: ['blockedReason', orNull],
  waitingOnId: ['waitingOnId', orNull],
  groupId: ['group', orNull],
  relatedType: ['relatedType'],
  relatedId: ['relatedId'],
  ownerOnly: ['ownerOnly'],
}

/** Maps each key present on `patch` to its persisted field; absent keys are left untouched. */
function presentFields(patch: object, fields: FieldMap): Record<string, unknown> {
  const values = patch as Readonly<Record<string, unknown>>
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key]) => has(patch, key))
      .map(([key, [field, convert]]) => [field, convert === undefined ? values[key] : convert(values[key])]),
  )
}

export function projectData(draft: ProjectDraft): Record<string, unknown> {
  return {
    name: draft.name,
    organization: draft.organizationId ?? null,
    owner: draft.ownerId ?? null,
    members: [...(draft.memberIds ?? [])],
    workflow: draft.workflowId,
    stageId: draft.stageId,
    ...(draft.startAt === undefined ? {} : { startAt: draft.startAt }),
    ...(draft.targetEndAt === undefined ? {} : { targetEndAt: draft.targetEndAt }),
    ...(draft.description === undefined ? {} : { description: draft.description }),
  }
}

function taskCoreData(draft: TaskDraft): Record<string, unknown> {
  return {
    title: draft.title,
    description: orNull(draft.description),
    project: orNull(draft.projectId),
    relatedType: orNull(draft.relatedType),
    relatedId: orNull(draft.relatedId),
    parentTask: orNull(draft.parentTaskId),
    workflow: draft.workflowId,
    stageId: draft.stageId,
    rank: draft.rank ?? DEFAULT_RANK,
    priority: draft.priority ?? 'none',
    repeat: draft.repeat ?? 'none',
    group: orNull(draft.groupId),
  }
}

function taskResponsibilityData(draft: TaskDraft): Record<string, unknown> {
  return {
    assignees: toList(draft.assigneeIds),
    primaryAssigneeId: draft.primaryAssigneeId ?? draft.assigneeIds?.[0] ?? null,
    collaboratorIds: toList(draft.collaboratorIds ?? draft.assigneeIds?.slice(1)),
    watcherIds: toList(draft.watcherIds),
    assignedById: draft.assignedById ?? null,
  }
}

function taskScheduleData(draft: TaskDraft): Record<string, unknown> {
  return {
    startAt: orNull(draft.startAt),
    dueAt: orNull(draft.dueAt),
    completedAt: orNull(draft.completedAt),
    ownerOnly: draft.ownerOnly ?? false,
    blockedReason: draft.blockedReason ?? null,
    waitingOnId: draft.waitingOnId ?? null,
  }
}

export function taskData(draft: TaskDraft): Record<string, unknown> {
  return {
    ...taskCoreData(draft),
    ...taskResponsibilityData(draft),
    ...taskScheduleData(draft),
    ...(draft.monthlyOrigin === undefined ? {} : { customData: { monthlyOrigin: draft.monthlyOrigin } }),
    ...(draft.monthlyOccurrenceKey === undefined ? {} : { monthlyOccurrenceKey: draft.monthlyOccurrenceKey }),
    ...(draft.requestKey === undefined ? {} : { requestKey: draft.requestKey }),
  }
}

export function projectPatchData(patch: ProjectPatch): Record<string, unknown> {
  return presentFields(patch, PROJECT_PATCH_FIELDS)
}

/** A date patch writes both dates; any other patch writes only the editable keys it carries. */
export function taskPatchData(patch: TaskPatch | TaskDatePatch): Record<string, unknown> {
  if (has(patch, 'startAt') || has(patch, 'dueAt')) {
    const dates = patch as TaskDatePatch
    return { startAt: dates.startAt, dueAt: dates.dueAt }
  }
  const data = presentFields(patch, TASK_PATCH_FIELDS)
  // Conditional writes skip the collection hook that keeps the queue sort key in step.
  const priority = (patch as TaskPatch).priority
  return priority === undefined ? data : { ...data, priorityWeight: PRIORITY_WEIGHT[priority] }
}
