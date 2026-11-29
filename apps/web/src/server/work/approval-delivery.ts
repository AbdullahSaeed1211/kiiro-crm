import { asId, domainError, err, ok, type Id, type Result } from '@ops/kernel'
import { issueApprovalsLink, PORTAL_LINK_DAYS, withdrawApprovalsLink, type PortalContact } from '@ops/module-billing'
import { POST as sendEmail } from '../api/routes/email/send/route'
import { portalUrl } from '../auth/invitation-url'
import type { ProductContext } from '../auth/context'
import { portalStaffDeps } from '../billing/portal-deps'
import { loadPortalWorkspace } from '../billing/portal-page'
import { OUTBOUND_EMAIL_DISABLED_MESSAGE, getOutboundEmailEnabled } from '../capabilities'
import { approvalLinkPlaceholder } from './approval-email'

const DAY_MS = 86_400_000

export interface Recipient {
  readonly id: Id
  readonly name: string
  readonly email: string
}

export interface SentMessage {
  readonly id: string
  readonly status: string
}

interface Email {
  readonly subject: string
  readonly textBody: string
}

const fail = <T>(code: Parameters<typeof domainError>[0], message: string): Result<T> => err(domainError(code, message))

/** The contacts of one company, oldest first. Read as the system; the caller has authorized the project. */
async function companyContacts(context: ProductContext, organizationId: Id): Promise<Recipient[]> {
  const found = await context.payload.find({
    collection: 'contacts',
    where: { organization: { equals: organizationId } },
    select: { firstName: true, lastName: true, email: true },
    sort: 'createdAt',
    limit: 200,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req: context.req,
  })
  return found.docs.map((doc) => ({
    id: asId(doc.id),
    name: [doc.firstName, doc.lastName].filter(Boolean).join(' '),
    email: typeof doc.email === 'string' ? doc.email.trim() : '',
  }))
}

/** The named contact, or the company's first contact with an email. */
async function chooseRecipient(
  context: ProductContext,
  organizationId: Id,
  contactId: string | undefined,
): Promise<Result<Recipient>> {
  const contacts = await companyContacts(context, organizationId)
  const chosen =
    contactId === undefined
      ? contacts.find((contact) => contact.email !== '')
      : contacts.find((contact) => contact.id === contactId)
  if (chosen === undefined)
    return fail(
      'VALIDATION',
      contactId === undefined
        ? 'Add a contact with an email to this company first.'
        : 'Choose a contact of this project’s company.',
    )
  return chosen.email === '' ? fail('VALIDATION', 'Add an email address to this contact first.') : ok(chosen)
}

/** An approvals link opens only the work waiting for approval, so access to the project (checked by the caller) is enough; no role applies. */
async function issueLink(context: ProductContext, organizationId: Id, recipient: Recipient) {
  const staff = await portalStaffDeps(context)
  const contact: PortalContact = { ...recipient, organizationId }
  const issued = await issueApprovalsLink(
    { ...staff, visibleContact: (id) => Promise.resolve(id === contact.id ? contact : undefined) },
    { contactId: recipient.id },
  )
  return { staff, issued }
}

/** Sends through the email API route, with the caller's own credentials, so its checks and history apply as for any send. */
async function deliver(
  request: Request,
  message: Email & { readonly to: string; readonly contactId: Id },
): Promise<Result<SentMessage>> {
  const headers = new Headers(request.headers)
  headers.set('content-type', 'application/json')
  headers.delete('content-length')
  const response = await sendEmail(
    new Request(new URL('/api/v1/email/send', request.url), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        recordType: 'contact',
        recordId: message.contactId,
        to: [message.to],
        subject: message.subject,
        textBody: message.textBody,
      }),
    }),
  )
  const body: unknown = await response.json().catch(() => undefined)
  const data: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : undefined
  if (response.ok && typeof data === 'object' && data !== null)
    return ok({ id: String(Reflect.get(data, 'id')), status: String(Reflect.get(data, 'status')) })
  return fail('UNAVAILABLE', 'The email could not be sent. Nothing was marked as sent.')
}

/** How one kind of approval is worded and recorded; the delivery steps around it are shared. */
export interface ApprovalSend {
  readonly context: ProductContext
  readonly request: Request
  readonly organizationId: Id | null
  readonly contactId: string | undefined
  readonly dryRun: boolean
  readonly compose: (recipient: Recipient, link: string, expiresAt: number) => Promise<Email>
  /** The preview body beyond the email itself. */
  readonly describe: Readonly<Record<string, unknown>>
  /** Runs after the email went out: marks the work sent and shapes the response. */
  readonly finish: (input: { recipient: Recipient; sent: SentMessage; expiresAt: number }) => Promise<Result<unknown>>
}

async function sendLive(input: ApprovalSend & { readonly organizationId: Id }, recipient: Recipient) {
  const { staff, issued } = await issueLink(input.context, input.organizationId, recipient)
  if (!issued.ok) return issued
  const expiresAt = issued.value.link.expiresAt
  const email = await input.compose(recipient, portalUrl(issued.value.token), expiresAt)
  const withdraw = () => withdrawApprovalsLink(staff, issued.value.link)
  // No email reached the client when the send fails or is refused, so the link made for it must not stay live.
  const sent = await deliver(input.request, { ...email, to: recipient.email, contactId: recipient.id }).catch(
    async (error: unknown) => {
      await withdraw()
      throw error
    },
  )
  if (sent.ok) return input.finish({ recipient, sent: sent.value, expiresAt })
  await withdraw()
  return sent
}

/** Previews (nothing is written or sent) or sends one approval email with one fresh portal link. */
export async function runApprovalSend(input: ApprovalSend): Promise<Result<unknown>> {
  if (input.organizationId === null) return fail('VALIDATION', 'Add a company to this project first.')
  const recipient = await chooseRecipient(input.context, input.organizationId, input.contactId)
  if (!recipient.ok) return recipient
  const emailEnabled = await getOutboundEmailEnabled()
  if (input.dryRun) {
    const locale = (await loadPortalWorkspace()).locale
    const email = await input.compose(
      recipient.value,
      approvalLinkPlaceholder(locale),
      Date.now() + PORTAL_LINK_DAYS * DAY_MS,
    )
    const contact = { id: recipient.value.id, name: recipient.value.name }
    return ok({ dryRun: true, emailEnabled, to: recipient.value.email, contact, ...email, ...input.describe })
  }
  if (!emailEnabled) return fail('UNAVAILABLE', OUTBOUND_EMAIL_DISABLED_MESSAGE)
  return sendLive({ ...input, organizationId: input.organizationId }, recipient.value)
}
