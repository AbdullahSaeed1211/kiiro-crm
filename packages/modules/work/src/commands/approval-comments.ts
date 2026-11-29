import { asId, err, invalidInput, ok, type Id } from '@ops/kernel'
import type { ApprovalComment, ApprovalCommentStore, ApprovalSubject } from '../ports/approval-comments'
import type { ClientAnswerer, ClientApprovalDeps, ClientApprovalProject } from '../ports/client-approval'
import type { WorkDeps, WorkResult } from '../ports/work'
import { approvalCommentBodySchema, clientCommentSchema } from '../comment-schema'
import { editableProject, notFound } from './agency-work-support'
import { notifyCommentSafely, rateRefusal, responsibleIds } from './client-approval-support'

/** Work deps plus the comment store and the display name staff comments carry. */
export interface ApprovalCommentDeps extends WorkDeps {
  readonly comments: ApprovalCommentStore
  readonly actorName: string
}

interface Subject {
  readonly id: Id
  readonly title: string
  readonly projectId: Id
  readonly ownerId: Id
}

const NAMES: Readonly<Record<ApprovalSubject, string>> = { deliverable: 'Deliverable', content: 'Content item' }

const activityData = (subject: ApprovalSubject, item: Subject, via: 'staff' | 'client_portal') => ({
  field: 'approval.comment',
  [subject === 'content' ? 'contentItemId' : 'deliverableId']: item.id,
  title: item.title,
  via,
})

async function staffSubject(deps: WorkDeps, subject: ApprovalSubject, id: Id): Promise<Subject | undefined> {
  return subject === 'deliverable' ? deps.repo.getDeliverable(id) : deps.repo.getContentItem(id)
}

/** The thread of an item the actor can see, oldest first. */
export async function listApprovalComments(
  deps: ApprovalCommentDeps,
  input: { readonly subject: ApprovalSubject; readonly subjectId: string },
): Promise<WorkResult<readonly ApprovalComment[]>> {
  const item = await staffSubject(deps, input.subject, asId(input.subjectId))
  if (item === undefined) return notFound(NAMES[input.subject])
  return ok(await deps.comments.list(input.subject, [item.id]))
}

/** A staff comment on an item whose project the actor may update; the client sees it in the portal, with no email. */
export async function postApprovalComment(
  deps: ApprovalCommentDeps,
  input: { readonly subject: ApprovalSubject; readonly subjectId: string; readonly body: unknown },
): Promise<WorkResult<ApprovalComment>> {
  const parsed = approvalCommentBodySchema.safeParse({ body: input.body })
  if (!parsed.success)
    return err(invalidInput(parsed.error.issues[0]?.message ?? 'Write a comment.', parsed.error.issues))
  const item = await staffSubject(deps, input.subject, asId(input.subjectId))
  if (item === undefined) return notFound(NAMES[input.subject])
  if ((await editableProject(deps, item.projectId)) === undefined) return notFound(NAMES[input.subject])
  const comment = await deps.comments.add({
    comment: {
      subject: input.subject,
      subjectId: item.id,
      projectId: item.projectId,
      side: 'staff',
      authorUserId: deps.actor.id,
      authorContactId: null,
      authorName: deps.actorName,
      body: parsed.data.body,
      createdAt: deps.clock.now(),
    },
    activity: activityData(input.subject, item, 'staff'),
  })
  return ok(comment)
}

const wasSent = (item: { readonly approvalSentAt: number | null; readonly status: string }): boolean =>
  item.approvalSentAt !== null && item.status !== 'draft'

async function clientSubject(
  deps: ClientApprovalDeps,
  organizationId: Id,
  input: { readonly subject: ApprovalSubject; readonly subjectId: Id },
): Promise<{ readonly item: Subject; readonly project: ClientApprovalProject } | undefined> {
  if (input.subject === 'deliverable') {
    const found = await deps.store.find(organizationId, input.subjectId)
    return found === undefined || found.deliverable.status === 'draft'
      ? undefined
      : { item: found.deliverable, project: found.project }
  }
  const found = await deps.store.findContent(organizationId, input.subjectId)
  // An item never sent for approval is not the client's to see.
  return found !== undefined && wasSent(found.item) ? { item: found.item, project: found.project } : undefined
}

/** A comment from the client on an item their company can see; staff are told, and the thread keeps it. */
export async function postClientComment(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  input: unknown,
): Promise<WorkResult<ApprovalComment>> {
  const limited = rateRefusal(deps, who, 'comment')
  if (limited !== undefined) return limited
  const parsed = clientCommentSchema.safeParse(input)
  if (!parsed.success)
    return err(invalidInput(parsed.error.issues[0]?.message ?? 'Write a comment.', parsed.error.issues))
  const { subject, subjectId, body } = parsed.data
  const found = await clientSubject(deps, who.organizationId, { subject, subjectId: asId(subjectId) })
  if (found === undefined) return notFound(NAMES[subject])
  const { item, project } = found
  const comment = await deps.comments.add({
    comment: {
      subject,
      subjectId: item.id,
      projectId: item.projectId,
      side: 'client',
      authorUserId: null,
      authorContactId: who.contactId,
      authorName: who.name,
      body,
      createdAt: deps.clock.now(),
    },
    activity: { ...activityData(subject, item, 'client_portal'), contactId: who.contactId, contactName: who.name },
  })
  await notifyCommentSafely(deps, {
    subject,
    subjectId: item.id,
    commentId: comment.id,
    title: item.title,
    project: { id: project.id, name: project.name },
    recipientIds: responsibleIds(project.ownerId, item.ownerId),
  })
  return ok(comment)
}

/** The request-changes note, saved as the first comment of the thread; the answer already records it, so no activity entry. */
export async function recordNoteAsComment(
  deps: ClientApprovalDeps,
  input: {
    readonly subject: ApprovalSubject
    readonly item: Pick<Subject, 'id' | 'projectId'>
    readonly who: ClientAnswerer
    readonly note: string | null
  },
): Promise<void> {
  const { subject, item, who, note } = input
  if (note === null) return
  await deps.comments
    .add({
      comment: {
        subject,
        subjectId: item.id,
        projectId: item.projectId,
        side: 'client',
        authorUserId: null,
        authorContactId: who.contactId,
        authorName: who.name,
        body: note,
        createdAt: deps.clock.now(),
      },
      activity: null,
    })
    .catch(() => undefined)
}

/** Attaches each item's thread to the rows the portal lists. */
export async function withComments<T extends { readonly id: Id }>(
  deps: ClientApprovalDeps,
  subject: ApprovalSubject,
  rows: readonly T[],
): Promise<(T & { readonly comments: readonly ApprovalComment[] })[]> {
  const all =
    rows.length === 0
      ? []
      : await deps.comments.list(
          subject,
          rows.map((row) => row.id),
        )
  return rows.map((row) => ({ ...row, comments: all.filter((comment) => comment.subjectId === row.id) }))
}
