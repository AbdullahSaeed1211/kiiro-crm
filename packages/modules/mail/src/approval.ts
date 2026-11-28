import { domainError, err, ok, type Result } from '@ops/kernel'
import { z } from 'zod'
import type { EmailMessage, MailRecordRef } from './contracts'

const MAX_REASON = 500

/** Body of a rejection: the reason is optional and shown with the decision. */
export const rejectSendSchema = z
  .object({
    reason: z
      .string('Reason must be text.')
      .trim()
      .max(MAX_REASON, `Keep the reason under ${String(MAX_REASON)} characters.`)
      .optional(),
  })
  .strict()

export type SendDecision = 'approve' | 'reject'

/** A decision to apply to a waiting message; approving moves it to `queued` and rejecting to `rejected`. */
export interface DecisionWrite {
  readonly id: string
  readonly status: 'queued' | 'rejected'
  readonly by: string
  readonly at: number
  readonly reason?: string
}

export interface DecisionRecord extends DecisionWrite {
  readonly record: MailRecordRef
  readonly decision: SendDecision
}

export interface ApprovalStore {
  /** Atomically decides a message only while it is `pending_approval`; `undefined` when it was not waiting. */
  decidePending(write: DecisionWrite): Promise<EmailMessage | undefined>
  /** Writes the decision to the record's activity feed, once per message. */
  recordDecision(input: DecisionRecord): Promise<void>
}

export interface DecideSendDeps {
  readonly store: ApprovalStore
  readonly now: number
  readonly onActivityError: (error: unknown) => void
}

export interface DecideSendInput {
  readonly id: string
  readonly decision: SendDecision
  readonly by: string
  readonly reason?: string
}

const NOT_WAITING = 'Nothing is waiting for approval here.'

/** Decides a waiting message once: the first caller wins and everyone after gets a conflict. */
export async function decideSend(deps: DecideSendDeps, input: DecideSendInput): Promise<Result<EmailMessage>> {
  const write: DecisionWrite = {
    id: input.id,
    status: input.decision === 'approve' ? 'queued' : 'rejected',
    by: input.by,
    at: deps.now,
    ...(input.reason === undefined || input.reason === '' ? {} : { reason: input.reason }),
  }
  const message = await deps.store.decidePending(write)
  if (message === undefined) return err(domainError('CONFLICT', NOT_WAITING))
  if (message.record !== undefined)
    await deps.store
      .recordDecision({ ...write, record: message.record, decision: input.decision })
      .catch(deps.onActivityError)
  return ok(message)
}
