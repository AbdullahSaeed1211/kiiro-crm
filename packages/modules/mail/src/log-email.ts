import { z } from 'zod'
import { domainError, err, invalidInput, ok, type Result } from '@ops/kernel'
import type { EmailMessage, MailRecordRef, MailStore } from './contracts'

const MAX_ADDRESSES = 50
const address = z.string().trim().min(3).max(320)

/** An email that already happened elsewhere, filed on a record without sending it. */
export const logEmailSchema = z.object({
  recordType: z.enum(['organization', 'project', 'task', 'contact', 'lead', 'deal']),
  recordId: z.string().trim().min(1).max(64),
  direction: z.enum(['in', 'out']),
  from: address,
  to: z.array(address).min(1).max(MAX_ADDRESSES),
  cc: z.array(address).max(MAX_ADDRESSES).optional(),
  subject: z.string().trim().max(998),
  textBody: z.string().max(50_000),
  messageId: z.string().trim().min(1).max(998),
  occurredAt: z.number().int().positive().optional(),
})

type LogEmailInput = z.infer<typeof logEmailSchema>

/** What the signed-in user may do with a record: nothing visible, read it, or change it. */
export type RecordAccessLevel = 'none' | 'read' | 'update'

type Store = Pick<MailStore, 'findMessageByMessageId' | 'createMessage' | 'addActivityIfAbsent' | 'notifyIfAbsent'>

export interface LogEmailDeps {
  readonly store: Store
  readonly recordAccess: (record: MailRecordRef) => Promise<RecordAccessLevel>
  readonly actorId: string
  readonly now: number
}

const sameRecord = (message: EmailMessage, record: MailRecordRef): boolean =>
  message.record?.type === record.type && message.record.id === record.id

/** The stored message for this record and external id, and the key a new one is stored under. */
async function lookup(store: Store, record: MailRecordRef, messageId: string) {
  const existing = await store.findMessageByMessageId(messageId)
  if (existing === undefined) return { key: messageId, found: undefined }
  if (sameRecord(existing, record)) return { key: messageId, found: existing }
  // The collection keys messageId globally, so the same external id on a second record is stored namespaced.
  const key = `${record.type}:${record.id}:${messageId}`
  return { key, found: await store.findMessageByMessageId(key) }
}

async function store(deps: LogEmailDeps, entry: { data: LogEmailInput; record: MailRecordRef; key: string }) {
  const { data, record, key } = entry
  const inbound = data.direction === 'in'
  const message = await deps.store.createMessage({
    direction: inbound ? 'inbound' : 'outbound',
    record,
    messageId: key,
    from: data.from,
    to: data.to,
    cc: data.cc ?? [],
    subject: data.subject,
    textBody: data.textBody,
    attachmentIds: [],
    status: inbound ? 'received' : 'sent',
    occurredAt: data.occurredAt ?? deps.now,
  })
  const verb = inbound ? 'email.received' : 'email.sent'
  await deps.store.addActivityIfAbsent({
    record,
    verb,
    messageId: key,
    occurredAt: message.occurredAt,
    actorId: deps.actorId,
  })
  if (inbound) await deps.store.notifyIfAbsent({ record, type: 'email_received', messageId: key })
  return message.id
}

/** Files an external message on a record once per record and external message id; a repeat returns the stored id. */
export async function logExternalEmail(
  deps: LogEmailDeps,
  input: unknown,
): Promise<Result<{ id: string; duplicate: boolean }>> {
  const parsed = logEmailSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('Some details are not valid.', parsed.error.issues))
  const record = { type: parsed.data.recordType, id: parsed.data.recordId }
  const access = await deps.recordAccess(record)
  if (access === 'none') return err(domainError('NOT_FOUND', 'record not found'))
  if (access !== 'update') return err(domainError('FORBIDDEN', 'not allowed to update this record'))
  const { key, found } = await lookup(deps.store, record, parsed.data.messageId)
  if (found !== undefined) return ok({ id: found.id, duplicate: true })
  return ok({ id: await store(deps, { data: parsed.data, record, key }), duplicate: false })
}
