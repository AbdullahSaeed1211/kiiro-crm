import config from '@payload-config'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { getPayload, type Payload } from 'payload'
import { z } from 'zod'
import { isOutboundEmailEnabled, OUTBOUND_EMAIL_DISABLED_MESSAGE } from '../../../../capabilities'
import { authenticate, requestForUser, type AuthContext } from '../../../../collaboration/auth'
import { badRequest, payloadNotFoundOrDenied, unauthorized } from '../../../../collaboration/responses'
import { failure, success } from '../../../respond'
import { authorizeAttachments, readAttachmentContent, type Env } from './attachments'
import { holdNotice, needsApproval } from '../../../approval'

const MAX_RECIPIENTS = 50
const MAX_SUBJECT = 998
const MAX_BODY = 200_000
const RECIPIENT_MESSAGE = `recordType, recordId and 1-${String(MAX_RECIPIENTS)} recipients are required.`

function isEmail(value: string): boolean {
  const at = value.indexOf('@')
  return at > 0 && at === value.lastIndexOf('@') && value.lastIndexOf('.') > at + 1 && at < value.length - 1
}

const sendSchema = z.object({
  recordType: z.enum(['organization', 'project', 'task', 'contact', 'lead', 'deal'], RECIPIENT_MESSAGE),
  recordId: z.string(RECIPIENT_MESSAGE).trim().min(1, RECIPIENT_MESSAGE),
  to: z
    .array(z.string().trim().toLowerCase().refine(isEmail, 'Enter valid recipient email addresses.'))
    .min(1, RECIPIENT_MESSAGE)
    .max(MAX_RECIPIENTS, RECIPIENT_MESSAGE)
    .transform((addresses) => [...new Set(addresses)]),
  subject: z
    .string('Subject is required and must be shorter.')
    .trim()
    .min(1, 'Subject is required and must be shorter.')
    .max(MAX_SUBJECT, 'Subject is required and must be shorter.'),
  textBody: z
    .string('Message is required and must be shorter.')
    .trim()
    .min(1, 'Message is required and must be shorter.')
    .max(MAX_BODY, 'Message is required and must be shorter.'),
  attachmentIds: z
    .array(z.string().trim().min(1, 'Attachment ids must not be empty.'))
    .default([])
    .transform((ids) => [...new Set(ids)]),
  inReplyTo: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
})

type SendInput = z.infer<typeof sendSchema>

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\n', '<br />')

export interface Delivery {
  readonly payload: Payload
  readonly context: AuthContext
  readonly input: SendInput
  readonly attachments: readonly { filename: string; contentType: string; content: string }[]
}

/** Records the message as queued before sending, so a crash mid-send leaves a visible row. */
async function queueMessage(
  { payload, context, input }: Delivery,
  provisionalId: string,
  status: 'queued' | 'pending_approval',
): Promise<string> {
  const requestedBy = status === 'pending_approval' ? { requestedBy: context.id } : {}
  const created = await payload.create({
    collection: 'emailMessages',
    data: {
      direction: 'outbound',
      recordType: input.recordType,
      recordId: input.recordId,
      messageId: provisionalId,
      ...(input.inReplyTo === undefined ? {} : { inReplyTo: input.inReplyTo }),
      from: context.user.email,
      to: [...input.to],
      cc: [],
      subject: input.subject,
      textBody: input.textBody,
      attachments: [...input.attachmentIds],
      status,
      ...requestedBy,
      occurredAt: Date.now(),
    },
    depth: 0,
    // The collection is system-write-only; the parent and attachment checks are the user-facing boundary.
    overrideAccess: true,
    user: context.user,
    req: requestForUser(payload, context.user),
  })
  return created.id
}

function markMessage(delivery: Delivery, id: string, data: Record<string, unknown>) {
  const { payload, context } = delivery
  return payload.update({
    collection: 'emailMessages',
    id,
    data,
    depth: 0,
    overrideAccess: true,
    user: context.user,
    req: requestForUser(payload, context.user),
  })
}

/** Sends the queued message and records the outcome; the response says which. */
async function deliver(delivery: Delivery, id: string, provisionalId: string): Promise<Response> {
  const { payload, input, attachments } = delivery
  try {
    const result = await payload.sendEmail({
      to: [...input.to],
      subject: input.subject,
      text: input.textBody,
      html: `<p>${escapeHtml(input.textBody)}</p>`,
      ...(attachments.length === 0 ? {} : { attachments }),
    })
    const providerId =
      typeof result === 'object' && result !== null && 'messageId' in result ? result.messageId : undefined
    await markMessage(delivery, id, {
      messageId: typeof providerId === 'string' ? providerId : provisionalId,
      status: 'sent',
    })
    return success({ status: 'sent', id }, 201)
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 2000) : 'Unable to send the message.'
    await markMessage(delivery, id, { status: 'failed', error: message }).catch(() => undefined)
    return failure('UNAVAILABLE', 'Unable to send the message.', { status: 502 })
  }
}

/** Queues the message, then sends it, or holds it for a person's approval; a queueing failure answers with the mapped error. */
async function queueAndDeliver(delivery: Delivery): Promise<Response> {
  const provisionalId = `queued-${crypto.randomUUID()}`
  const held = needsApproval(delivery.context)
  let queuedId: string
  try {
    queuedId = await queueMessage(delivery, provisionalId, held ? 'pending_approval' : 'queued')
  } catch (error) {
    return payloadNotFoundOrDenied(error) ?? failure('INTERNAL', 'Unable to queue the message.')
  }
  if (!held) return deliver(delivery, queuedId, provisionalId)
  await holdNotice(delivery.payload, delivery.context, {
    id: queuedId,
    recordType: delivery.input.recordType,
    recordId: delivery.input.recordId,
    what: `an email: ${delivery.input.subject}`,
  })
  return success({ status: 'pending_approval', id: queuedId }, 202)
}

/** The send input a held email was saved with, checked again like a fresh send; undefined if it no longer parses. */
export function storedEmailInput(row: Record<string, unknown>): SendInput | undefined {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '')
  const list = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item : '')) : []
  const parsed = sendSchema.safeParse({
    recordType: text(row.recordType),
    recordId: text(row.recordId),
    to: list(row.to),
    subject: text(row.subject),
    textBody: text(row.textBody),
    attachmentIds: list(row.attachments),
    inReplyTo: text(row.inReplyTo),
  })
  return parsed.success ? parsed.data : undefined
}

/** Everything a normal send checks, for a held email at approval time; the approver's access applies. */
export async function prepareApproved(
  { payload, context, env }: { payload: Payload; context: AuthContext; env: Env },
  input: SendInput,
): Promise<Delivery | Response> {
  if (!isOutboundEmailEnabled(env.MAIL_TRANSPORT)) return failure('UNAVAILABLE', OUTBOUND_EMAIL_DISABLED_MESSAGE)
  const authorized = await authorizeAttachments(payload, context, input)
  if (authorized instanceof Response) return authorized
  const attachments = await readAttachmentContent(env, authorized)
  return attachments instanceof Response ? attachments : { payload, context, input, attachments }
}

/** Sends a held email after its approval was recorded; the row is already `queued`. */
export const deliverApproved = deliver

/** Validates the JSON body, or answers 400. */
async function readInput(request: Request): Promise<SendInput | Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return badRequest('A JSON body is required.')
  }
  const parsed = sendSchema.safeParse(body)
  return parsed.success ? parsed.data : badRequest(parsed.error.issues[0]?.message ?? 'The request is invalid.')
}

/** Sends an authenticated, record-scoped message and persists queued/sent/failed state for retry visibility. */
export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config })
  const context = await authenticate(payload, request)
  if (context === null) return unauthorized()
  const { env } = await getCloudflareContext({ async: true })
  if (!isOutboundEmailEnabled(env.MAIL_TRANSPORT)) return failure('UNAVAILABLE', OUTBOUND_EMAIL_DISABLED_MESSAGE)
  const input = await readInput(request)
  if (input instanceof Response) return input
  const authorized = await authorizeAttachments(payload, context, input)
  if (authorized instanceof Response) return authorized
  const attachments = await readAttachmentContent(env, authorized)
  if (attachments instanceof Response) return attachments
  return queueAndDeliver({ payload, context, input, attachments })
}
