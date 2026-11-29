import { asId, domainError, err, invalidInput, ok, type Id } from '@ops/kernel'
import type { ClientAnswerer, ClientApprovalDeps, ClientContentItem } from '../ports/client-approval'
import type { ContentItemRecord, WorkDeps, WorkResult } from '../ports/work'
import { answerContentSchema, approveContentBatchSchema, sendContentApprovalSchema } from '../schema'
import { recordNoteAsComment, withComments } from './approval-comments'
import { conflict, editableProject, FIELD_CHANGED, notFound, nullableText, PROJECT_RECORD } from './agency-work-support'
import {
  ALREADY_ANSWERED,
  answerActivity,
  DECISION_STATUS,
  notifySafely,
  OUT_OF_DATE,
  rateRefusal,
  responsibleIds,
} from './client-approval-support'

type Answer = ReturnType<typeof answerContentSchema.parse>
type Found = NonNullable<Awaited<ReturnType<ClientApprovalDeps['store']['findContent']>>>

/** What a client sees for their company: content items that were sent, with their answers. */
export async function listClientContent(
  deps: ClientApprovalDeps,
  organizationId: Id,
): Promise<readonly ClientContentItem[]> {
  return withComments(deps, 'content', await deps.store.listContentForOrganization(organizationId))
}

function refusal(item: ContentItemRecord, answer: Pick<Answer, 'version'>): WorkResult<never> | undefined {
  // An item never sent for approval is not the client's to see.
  if (item.approvalSentAt === null || item.status === 'draft') return notFound('Content item')
  if (item.status !== 'awaiting_approval') return err(domainError('CONFLICT', ALREADY_ANSWERED))
  if (item.updatedAt !== answer.version) return err(domainError('CONFLICT', OUT_OF_DATE))
  return undefined
}

async function saveAnswer(
  deps: ClientApprovalDeps,
  input: { readonly who: ClientAnswerer; readonly found: Found; readonly answer: Answer },
): Promise<WorkResult<ContentItemRecord>> {
  const { who, found, answer } = input
  const status = DECISION_STATUS[answer.decision]
  const now = deps.clock.now()
  const note = nullableText(answer.note)
  const saved = await deps.store.saveContent({
    record: found.item,
    patch: { status, respondedAt: now, respondedByContactId: who.contactId, responseNote: note },
    activity: answerActivity('content', found.item, { status, note, version: answer.version, who }),
    occurredAt: now,
  })
  if (saved === undefined) return err(domainError('CONFLICT', ALREADY_ANSWERED))
  await recordNoteAsComment(deps, { subject: 'content', item: saved, who, note })
  return ok(saved)
}

async function answerOne(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  answer: Answer,
): Promise<WorkResult<{ readonly saved: ContentItemRecord; readonly found: Found }>> {
  const found = await deps.store.findContent(who.organizationId, asId(answer.contentItemId))
  if (found === undefined) return notFound('Content item')
  const refused = refusal(found.item, answer)
  if (refused !== undefined) return refused
  const saved = await saveAnswer(deps, { who, found, answer })
  return saved.ok ? ok({ saved: saved.value, found }) : saved
}

/** The client approves or asks for changes on one content item; one answer per version, as for a deliverable. */
export async function answerContentAsClient(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  input: unknown,
): Promise<WorkResult<ContentItemRecord>> {
  const limited = rateRefusal(deps, who)
  if (limited !== undefined) return limited
  const parsed = answerContentSchema.safeParse(input)
  if (!parsed.success)
    return err(invalidInput(parsed.error.issues[0]?.message ?? 'Your answer is invalid.', parsed.error.issues))
  const result = await answerOne(deps, who, parsed.data)
  if (!result.ok) return result
  const { saved, found } = result.value
  await notifySafely(deps, {
    kind: 'content',
    subjectId: saved.id,
    title: saved.title,
    version: saved.updatedAt,
    count: 1,
    project: found.project,
    decision: parsed.data.decision,
    recipientIds: responsibleIds(found.project.ownerId, saved.ownerId),
  })
  return ok(saved)
}

/**
 * The client approves a batch in one click. Counts as one attempt for the rate limit; each item is still checked
 * against the version the client read, and an item that changed or was answered is reported, not approved.
 */
export async function approveContentBatchAsClient(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  input: unknown,
): Promise<WorkResult<{ readonly approved: number; readonly refused: number }>> {
  const limited = rateRefusal(deps, who)
  if (limited !== undefined) return limited
  const parsed = approveContentBatchSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('Your answer is invalid.', parsed.error.issues))
  const approved = await approveEach(deps, who, parsed.data.items)
  await notifyBatch(deps, approved)
  return ok({ approved: approved.length, refused: parsed.data.items.length - approved.length })
}

async function approveEach(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  items: readonly { readonly contentItemId: string; readonly version: number }[],
): Promise<{ readonly saved: ContentItemRecord; readonly found: Found }[]> {
  const approved: { readonly saved: ContentItemRecord; readonly found: Found }[] = []
  for (const entry of items) {
    const result = await answerOne(deps, who, { ...entry, decision: 'approve' })
    if (result.ok) approved.push(result.value)
  }
  return approved
}

async function notifyBatch(
  deps: ClientApprovalDeps,
  approved: readonly { readonly saved: ContentItemRecord; readonly found: Found }[],
): Promise<void> {
  const first = approved[0]
  if (first === undefined) return
  const { saved, found } = first
  await notifySafely(deps, {
    kind: 'content',
    subjectId: saved.id,
    title: saved.title,
    version: saved.updatedAt,
    count: approved.length,
    project: found.project,
    decision: 'approve',
    recipientIds: responsibleIds(found.project.ownerId, saved.ownerId),
  })
}

const READY: readonly ContentItemRecord['status'][] = ['draft', 'changes_requested']

async function chosenItems(deps: WorkDeps, input: ReturnType<typeof sendContentApprovalSchema.parse>) {
  if (input.contentItemIds !== undefined) {
    const found = await Promise.all(input.contentItemIds.map((id) => deps.repo.getContentItem(asId(id))))
    return found.flatMap((item) => (item !== undefined && String(item.projectId) === input.projectId ? [item] : []))
  }
  const [year = 0, month = 1] = (input.month ?? '').split('-').map(Number)
  const items = await deps.repo.listContentItems({
    from: Date.UTC(year, month - 1, 1),
    to: Date.UTC(year, month, 1) - 1,
    projectId: asId(input.projectId),
  })
  return items.filter((item) => item.publishAt !== null)
}

/** The items of a request that may be sent now, or the refusal that says why not. */
function sendable(
  chosen: readonly ContentItemRecord[],
  input: ReturnType<typeof sendContentApprovalSchema.parse>,
): WorkResult<readonly ContentItemRecord[]> {
  const ids = input.contentItemIds
  if (ids !== undefined && chosen.length !== new Set(ids).size) return notFound('Content item')
  const items = chosen
    .filter((item) => READY.includes(item.status))
    .sort((a, b) => (a.publishAt ?? 0) - (b.publishAt ?? 0))
  const incomplete = items.length === 0 || (ids !== undefined && items.length !== chosen.length)
  return incomplete
    ? err(domainError('CONFLICT', 'Only drafts and items with requested changes can be sent for approval.'))
    : ok(items)
}

/** The items staff may send: those of a project the actor may update, ready to send, soonest first. */
export async function prepareContentApproval(deps: WorkDeps, input: unknown) {
  const parsed = sendContentApprovalSchema.safeParse(input)
  if (!parsed.success)
    return err(invalidInput(parsed.error.issues[0]?.message ?? 'Choose what to send.', parsed.error.issues))
  const project = await editableProject(deps, asId(parsed.data.projectId))
  if (project === undefined) return notFound('Project')
  const items = sendable(await chosenItems(deps, parsed.data), parsed.data)
  return items.ok ? ok({ project, items: items.value, request: parsed.data }) : items
}

/** Marks the items as waiting for the client, with one project activity entry for the batch. */
export async function markContentSent(
  deps: WorkDeps,
  input: { readonly projectId: Id; readonly items: readonly ContentItemRecord[]; readonly contactId: Id },
): Promise<WorkResult<readonly ContentItemRecord[]>> {
  const now = deps.clock.now()
  const saved = await deps.uow.run(async () => {
    const updated: ContentItemRecord[] = []
    for (const item of input.items) {
      const record = await deps.repo.updateContentItem(
        item.id,
        {
          status: 'awaiting_approval',
          approvalSentAt: now,
          respondedAt: null,
          respondedByContactId: null,
          responseNote: null,
        },
        item.updatedAt,
      )
      if (record === undefined) return undefined
      updated.push(record)
    }
    await deps.repo.addActivity({
      record: { type: PROJECT_RECORD, id: input.projectId },
      verb: FIELD_CHANGED,
      actorId: deps.actor.id,
      occurredAt: now,
      data: {
        field: 'content.approval_sent',
        count: updated.length,
        contentItemIds: updated.map((record) => record.id),
        contactId: input.contactId,
      },
    })
    return updated
  })
  return saved === undefined ? conflict() : ok(saved)
}
