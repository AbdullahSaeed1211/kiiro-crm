import { ok, type Result } from '@ops/kernel'
import { prepareApprovalSend, respondToDeliverable, type DeliverableRecord, type ProjectRecord } from '@ops/module-work'
import { recordAuditEvent } from '../audit/record'
import type { ProductContext } from '../auth/context'
import { loadPortalWorkspace } from '../billing/portal-page'
import { workCommandDeps } from '../container'
import { runApprovalSend, type Recipient, type SentMessage } from './approval-delivery'
import { approvalEmail } from './approval-email'

type Deps = Awaited<ReturnType<typeof workCommandDeps>>

interface Sending {
  readonly context: ProductContext
  readonly deps: Deps
  readonly deliverable: DeliverableRecord
  readonly project: ProjectRecord
  readonly note: string | undefined
}

async function compose(input: Sending, recipient: Recipient, link: { url: string; expiresAt: number }) {
  const workspace = await loadPortalWorkspace()
  return approvalEmail({
    locale: workspace.locale,
    agency: workspace.brand.appName,
    contactName: recipient.name,
    project: input.project.name,
    title: input.deliverable.title,
    note: input.note,
    link: link.url,
    expiresAt: link.expiresAt,
  })
}

async function markSent(
  input: Sending,
  done: { readonly recipient: Recipient; readonly sent: SentMessage; readonly expiresAt: number },
): Promise<Result<unknown>> {
  const { deliverable } = input
  await recordAuditEvent(input.context, {
    verb: 'deliverable.approval_sent',
    summary: `${deliverable.title} to ${done.recipient.email}`,
    data: { deliverableId: deliverable.id, contactId: done.recipient.id, messageId: done.sent.id },
  })
  // A held message (waiting for an owner) is not yet with the client, so the deliverable stays as it is.
  if (done.sent.status !== 'sent') return ok({ dryRun: false, message: done.sent, deliverable })
  const marked = await respondToDeliverable(input.deps, {
    deliverableId: deliverable.id,
    expectedUpdatedAt: deliverable.updatedAt,
    status: 'sent_to_client',
  })
  if (!marked.ok) return marked
  return ok({
    dryRun: false,
    to: done.recipient.email,
    message: done.sent,
    linkExpiresAt: done.expiresAt,
    deliverable: marked.value,
  })
}

/** `POST /api/v1/deliverables/:id/send-for-approval`: previews or sends the approval email, then marks the deliverable sent. */
export async function sendForApproval(input: {
  readonly context: ProductContext
  readonly request: Request
  readonly deliverableId: string
  readonly body: Readonly<Record<string, unknown>>
}): Promise<Result<unknown>> {
  const deps = await workCommandDeps(input.context)
  const prepared = await prepareApprovalSend(deps, { ...input.body, deliverableId: input.deliverableId })
  if (!prepared.ok) return prepared
  const { deliverable, project, request: options } = prepared.value
  const sending: Sending = { context: input.context, deps, deliverable, project, note: options.message }
  return runApprovalSend({
    context: input.context,
    request: input.request,
    organizationId: project.organizationId,
    contactId: options.contactId,
    dryRun: options.dryRun === true,
    compose: (recipient, link, expiresAt) => compose(sending, recipient, { url: link, expiresAt }),
    describe: { deliverable: { id: deliverable.id, title: deliverable.title, status: deliverable.status } },
    finish: (done) => markSent(sending, done),
  })
}
