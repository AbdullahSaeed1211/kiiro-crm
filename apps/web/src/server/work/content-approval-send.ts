import { ok, type Result } from '@ops/kernel'
import { markContentSent, prepareContentApproval, type ContentItemRecord, type ProjectRecord } from '@ops/module-work'
import { recordAuditEvent } from '../audit/record'
import type { ProductContext } from '../auth/context'
import { loadPortalWorkspace } from '../billing/portal-page'
import { workCommandDeps } from '../container'
import { runApprovalSend, type Recipient, type SentMessage } from './approval-delivery'
import { approvalBatchEmail } from './approval-email'

type Deps = Awaited<ReturnType<typeof workCommandDeps>>

interface Sending {
  readonly context: ProductContext
  readonly deps: Deps
  readonly project: ProjectRecord
  readonly items: readonly ContentItemRecord[]
  readonly note: string | undefined
}

async function compose(input: Sending, recipient: Recipient, link: { url: string; expiresAt: number }) {
  const workspace = await loadPortalWorkspace()
  return approvalBatchEmail({
    locale: workspace.locale,
    agency: workspace.brand.appName,
    contactName: recipient.name,
    project: input.project.name,
    note: input.note,
    link: link.url,
    expiresAt: link.expiresAt,
    items: input.items,
  })
}

async function markSent(
  input: Sending,
  done: { readonly recipient: Recipient; readonly sent: SentMessage; readonly expiresAt: number },
): Promise<Result<unknown>> {
  await recordAuditEvent(input.context, {
    verb: 'content.approval_sent',
    summary: `${String(input.items.length)} items in ${input.project.name} to ${done.recipient.email}`,
    data: { projectId: input.project.id, contactId: done.recipient.id, messageId: done.sent.id },
  })
  // A held message (waiting for an owner) is not yet with the client, so the items stay as they are.
  if (done.sent.status !== 'sent') return ok({ dryRun: false, message: done.sent, items: input.items })
  const marked = await markContentSent(input.deps, {
    projectId: input.project.id,
    items: input.items,
    contactId: done.recipient.id,
  })
  if (!marked.ok) return marked
  return ok({
    dryRun: false,
    to: done.recipient.email,
    message: done.sent,
    linkExpiresAt: done.expiresAt,
    items: marked.value,
  })
}

/** `POST /api/v1/projects/:id/content-approvals`: previews or sends one email and one link for a batch of content. */
export async function sendContentApproval(input: {
  readonly context: ProductContext
  readonly request: Request
  readonly projectId: string
  readonly body: Readonly<Record<string, unknown>>
}): Promise<Result<unknown>> {
  const deps = await workCommandDeps(input.context)
  const prepared = await prepareContentApproval(deps, { ...input.body, projectId: input.projectId })
  if (!prepared.ok) return prepared
  const { project, items, request: options } = prepared.value
  const sending: Sending = { context: input.context, deps, project, items, note: options.message }
  return runApprovalSend({
    context: input.context,
    request: input.request,
    organizationId: project.organizationId,
    contactId: options.contactId,
    dryRun: options.dryRun === true,
    compose: (recipient, link, expiresAt) => compose(sending, recipient, { url: link, expiresAt }),
    describe: {
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        channel: item.channel,
        publishAt: item.publishAt,
      })),
    },
    finish: (done) => markSent(sending, done),
  })
}
