import { z } from 'zod'
import { TASK_REPEATS } from './domain/recurrence'

/** Epoch milliseconds (zod rejects NaN and infinities), or `null` to clear the date. */
const date = z.number().nullable()
const nonEmptyId = z.string().min(1)
/** An optional reference; absent and `null` both mean "none". */
const optionalRef = nonEmptyId.nullable().optional()
const description = z.string().max(20_000, 'Use 20,000 characters or fewer.').nullable()
const title = z.string().trim().min(1, 'Enter a title.').max(300, 'Use 300 characters or fewer.')
export const createTodayTaskSchema = z.strictObject({ title })

/** A task can be added to or removed from the signed-in person's plan without editing its deadline. */
export const taskDayPlanSchema = z.strictObject({ taskId: nonEmptyId })
export const currentFocusSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), taskId: nonEmptyId }),
  z.strictObject({ action: z.literal('stop') }),
])
const projectName = z.string().trim().min(1, 'Enter a project name.').max(200, 'Use 200 characters or fewer.')
const priority = z.enum(['none', 'low', 'medium', 'high', 'urgent'])
const version = z.number()
const repeat = z.enum(TASK_REPEATS)
const agencyTitle = z.string().trim().min(1, 'Enter a title.').max(300, 'Use 300 characters or fewer.')
const optionalNote = z.string().trim().max(5_000).nullable().optional()
const webUrl = z
  .url()
  .max(2_000)
  .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), { message: 'Use a secure web link.' })
  .nullable()
  .optional()

export const createDeliverableSchema = z.strictObject({
  projectId: nonEmptyId,
  title: agencyTitle,
  ownerId: nonEmptyId.optional(),
  description: z.string().trim().max(5_000, 'Use 5,000 characters or fewer.').nullable().optional(),
  linkUrl: webUrl,
  attachmentId: optionalRef,
})

export const respondToDeliverableSchema = z.strictObject({
  deliverableId: nonEmptyId,
  expectedUpdatedAt: version,
  status: z.enum(['sent_to_client', 'approved', 'changes_requested']),
  responseNote: optionalNote,
})

/** The client's answer from the portal; a request for changes must say what to change. */
export const answerDeliverableSchema = z
  .strictObject({
    deliverableId: nonEmptyId,
    /** The `updatedAt` of the version the client read. */
    version,
    decision: z.enum(['approve', 'request_changes']),
    note: optionalNote,
  })
  .refine((value) => value.decision === 'approve' || (value.note ?? '') !== '', {
    path: ['note'],
    message: 'Say what should change.',
  })

/** The client's answer to one content item. */
export const answerContentSchema = z
  .strictObject({
    contentItemId: nonEmptyId,
    version,
    decision: z.enum(['approve', 'request_changes']),
    note: optionalNote,
  })
  .refine((value) => value.decision === 'approve' || (value.note ?? '') !== '', {
    path: ['note'],
    message: 'Say what should change.',
  })

/** The client approves several content items at once; each is checked against the version they read. */
export const approveContentBatchSchema = z.strictObject({
  items: z
    .array(z.strictObject({ contentItemId: nonEmptyId, version }))
    .min(1)
    .max(100),
})

/** Sending content items, chosen by id or by publish month, to one client contact in one message. */
const sendContentApprovalFields = z.strictObject({
  contentItemIds: z.array(nonEmptyId).min(1).max(100).optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/u, 'Use a month like 2026-12.')
    .optional(),
  contactId: nonEmptyId.optional(),
  message: z.string().trim().max(2_000, 'Use 2,000 characters or fewer.').optional(),
  dryRun: z.boolean().optional(),
})
const oneSelection = {
  check: (value: { contentItemIds?: unknown; month?: unknown }) =>
    (value.contentItemIds === undefined) !== (value.month === undefined),
  options: { message: 'Choose contentItemIds or a month, not both.', path: ['contentItemIds'] },
}
/** The request body of the batch send; the project comes from the path. */
export const sendContentApprovalBodySchema = sendContentApprovalFields.refine(oneSelection.check, oneSelection.options)
export const sendContentApprovalSchema = sendContentApprovalFields
  .extend({ projectId: nonEmptyId })
  .refine(oneSelection.check, oneSelection.options)

/** Sending a deliverable to a client contact for approval, or previewing that message. */
export const sendForApprovalSchema = z.strictObject({
  deliverableId: nonEmptyId,
  contactId: nonEmptyId.optional(),
  message: z.string().trim().max(2_000, 'Use 2,000 characters or fewer.').optional(),
  dryRun: z.boolean().optional(),
})

export const createContentItemSchema = z
  .strictObject({
    projectId: nonEmptyId,
    title: agencyTitle,
    body: z.string().trim().max(20_000).nullable().optional(),
    channel: z.string().trim().max(100).optional(),
    publishAt: z.number().nonnegative().nullable().optional(),
    status: z.enum(['draft', 'scheduled', 'published']).optional(),
    ownerId: nonEmptyId.optional(),
  })
  .refine(
    (value) =>
      value.status === undefined ||
      value.status === 'draft' ||
      (value.publishAt !== null && value.publishAt !== undefined && !!value.channel?.trim()),
    {
      message: 'Scheduled or published content needs a date and channel.',
      path: ['publishAt'],
    },
  )

export const updateContentItemSchema = z.strictObject({
  contentItemId: nonEmptyId,
  expectedUpdatedAt: version,
  patch: z
    .strictObject({
      title: agencyTitle.optional(),
      body: z.string().trim().max(20_000).nullable().optional(),
      channel: z.string().trim().max(100).nullable().optional(),
      publishAt: z.number().nonnegative().nullable().optional(),
      // The client's states are accepted so a form can echo the current one; the command refuses a change to them.
      status: z
        .enum(['draft', 'awaiting_approval', 'changes_requested', 'approved', 'scheduled', 'published'])
        .optional(),
      ownerId: nonEmptyId.optional(),
    })
    .refine((patch) => Object.keys(patch).length > 0, { message: 'Change at least one field.' }),
})

const startNotAfterDue = (value: { startAt?: number | null | undefined; dueAt?: number | null | undefined }): boolean =>
  typeof value.startAt !== 'number' || typeof value.dueAt !== 'number' || value.startAt <= value.dueAt
const startNotAfterTarget = (value: {
  startAt?: number | null | undefined
  targetEndAt?: number | null | undefined
}): boolean =>
  typeof value.startAt !== 'number' || typeof value.targetEndAt !== 'number' || value.startAt <= value.targetEndAt

/** Input of `createTask`. Absent optional fields default to `null`, no assignee, and priority `none`. */
export const createTaskSchema = z
  .strictObject({
    title,
    description: description.optional(),
    projectId: optionalRef,
    parentTaskId: optionalRef,
    assigneeIds: z.array(nonEmptyId).optional(),
    primaryAssigneeId: optionalRef,
    collaboratorIds: z.array(nonEmptyId).optional(),
    watcherIds: z.array(nonEmptyId).optional(),
    blockedReason: z.string().trim().min(1, 'Explain what is blocking this task.').max(1000).nullable().optional(),
    waitingOnId: optionalRef,
    groupId: optionalRef,
    priority: priority.optional(),
    repeat: repeat.optional(),
    relatedType: z.string().nullable().optional(),
    relatedId: optionalRef,
    startAt: date.optional(),
    dueAt: date.optional(),
    ownerOnly: z.boolean().optional(),
    requestKey: z.string().trim().min(1).max(128).optional(),
  })
  .refine(startNotAfterDue, { message: 'The start date must not be after the due date.', path: ['startAt'] })
  .refine(
    (value) =>
      value.waitingOnId === null ||
      value.waitingOnId === undefined ||
      (value.blockedReason !== null && value.blockedReason !== undefined),
    {
      message: 'A waiting person requires a blocked reason.',
      path: ['waitingOnId'],
    },
  )

/** Editable task fields; stage, dates and completion have their own commands. */
export const taskPatchSchema = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    priority: priority.optional(),
    repeat: repeat.optional(),
    assigneeIds: z.array(nonEmptyId).optional(),
    primaryAssigneeId: optionalRef,
    collaboratorIds: z.array(nonEmptyId).optional(),
    watcherIds: z.array(nonEmptyId).optional(),
    blockedReason: z.string().trim().min(1, 'Explain what is blocking this task.').max(1000).nullable().optional(),
    waitingOnId: optionalRef,
    groupId: nonEmptyId.nullable().optional(),
    relatedType: z.string().nullable().optional(),
    relatedId: nonEmptyId.nullable().optional(),
    ownerOnly: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Change at least one field.' })

/** Input of `updateTask`: the patch applies only while the task still has `expectedUpdatedAt`. */
export const updateTaskSchema = z.object({ taskId: nonEmptyId, expectedUpdatedAt: version, patch: taskPatchSchema })

/** Input of `moveTask`; the optional neighbours place the task between two cards of the destination stage. */
export const moveTaskSchema = z.object({
  taskId: nonEmptyId,
  toStageId: nonEmptyId,
  expectedUpdatedAt: version,
  beforeTaskId: nonEmptyId.optional(),
  afterTaskId: nonEmptyId.optional(),
})

/** Input of `createProject`. The owner defaults to the acting user. */
export const createProjectSchema = z
  .strictObject({
    name: projectName,
    organizationId: nonEmptyId.nullable().optional(),
    ownerId: nonEmptyId.nullable().optional(),
    memberIds: z.array(nonEmptyId).optional(),
    startAt: date.optional(),
    targetEndAt: date.optional(),
    description: description.optional(),
  })
  .refine(startNotAfterTarget, { message: 'The start date must not be after the target end date.', path: ['startAt'] })

/** Editable project fields; stage, owner and membership have their own commands. */
export const projectPatchSchema = z.strictObject({
  name: projectName.optional(),
  organizationId: nonEmptyId.nullable().optional(),
  startAt: date.optional(),
  targetEndAt: date.optional(),
  description: z.string().nullable().optional(),
})

/** Input of `updateProject`: the patch applies only while the project still has `expectedUpdatedAt`. */
export const updateProjectSchema = z.object({
  projectId: nonEmptyId,
  expectedUpdatedAt: version,
  patch: projectPatchSchema,
})

export const setProjectRetainerSchema = z.strictObject({
  projectId: nonEmptyId,
  retainer: z.boolean(),
  expectedUpdatedAt: version,
})

/** Monthly design work orders are opt-in and use calendar days, independent of the tenant timezone. */
export const configureProjectMonthlyDesignSchema = z.strictObject({
  projectId: nonEmptyId,
  expectedUpdatedAt: version,
  enabled: z.boolean(),
  title: z.string().trim().min(1, 'Enter a work order title.').max(200, 'Use 200 characters or fewer.'),
  assigneeIds: z.array(nonEmptyId),
  issueDay: z.number().int().min(1).max(31).default(23),
  dueDay: z.number().int().min(1).max(31).default(3),
})

/** Persisted shape validated whenever monthly design settings are read from project custom data. */
export const monthlyDesignConfigSchema = z.strictObject({
  enabled: z.boolean(),
  title: z.string().trim().min(1).max(200),
  assigneeIds: z.array(nonEmptyId),
  issueDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  effectiveFrom: z.number().nonnegative(),
})

/** Compare-and-set guard for commands that only need the record's current version. */
export const expectedVersionSchema = z.object({ expectedUpdatedAt: version })

/** Input of `setTaskDates`; both dates are replaced, `null` clears one. */
export const taskDatesSchema = z
  .object({ startAt: date, dueAt: date, expectedUpdatedAt: version })
  .refine(startNotAfterDue, { message: 'The start date must not be after the due date.', path: ['startAt'] })

/** Input of `addProjectMember`. */
export const projectMemberSchema = z.object({ memberId: nonEmptyId, expectedUpdatedAt: version })

export type TaskPatchInput = z.infer<typeof taskPatchSchema>
export type CreateProjectInput = z.infer<typeof createProjectSchema>
export type ProjectPatchInput = z.infer<typeof projectPatchSchema>
