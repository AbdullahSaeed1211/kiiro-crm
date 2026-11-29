import { domainError, err, type Id } from '@ops/kernel'
import type { ClientCommentEvent } from '../ports/approval-comments'
import type { ClientAnswerEvent, ClientAnswerer, ClientApprovalDeps } from '../ports/client-approval'
import type { WorkResult } from '../ports/work'

export const ALREADY_ANSWERED = 'This was already answered.'
export const OUT_OF_DATE = 'This was updated after you opened it. Reload the page to see the latest version.'
const RATE_LIMITED = {
  answer: 'Too many answers in a short time. Wait a moment and try again.',
  comment: 'Too many comments in a short time. Wait a moment and try again.',
} as const

export const DECISION_STATUS = { approve: 'approved', request_changes: 'changes_requested' } as const

/** Counts an attempt against the link; a refusal says how long to wait. Answers and comments share one budget. */
export function rateRefusal(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  action: keyof typeof RATE_LIMITED = 'answer',
): WorkResult<never> | undefined {
  const limit = deps.allow(`approval-answer:${who.linkId}`)
  return limit.allowed
    ? undefined
    : err(domainError('RATE_LIMITED', RATE_LIMITED[action], { retryAfterSeconds: limit.retryAfterSeconds }))
}

/** The distinct people responsible for the work. */
export const responsibleIds = (...ids: readonly (Id | null)[]): Id[] => [...new Set(ids.flatMap((id) => id ?? []))]

/** The answer is saved; a notification failure must not turn it into an apparent failure. */
export async function notifySafely(deps: ClientApprovalDeps, event: ClientAnswerEvent): Promise<void> {
  await deps.notify?.(event).catch(() => undefined)
}

/** The comment is saved; a notification failure must not turn it into an apparent failure. */
export async function notifyCommentSafely(deps: ClientApprovalDeps, event: ClientCommentEvent): Promise<void> {
  await deps.notifyComment?.(event).catch(() => undefined)
}

/** The project activity entry for a client's answer: what was answered, to which version, and by whom. */
export function answerActivity(
  kind: 'deliverable' | 'content',
  subject: { readonly id: Id; readonly title: string },
  answer: {
    readonly status: string
    readonly note: string | null
    readonly version: number
    readonly who: ClientAnswerer
  },
): Readonly<Record<string, unknown>> {
  return {
    field: `${kind}.response`,
    [kind === 'content' ? 'contentItemId' : 'deliverableId']: subject.id,
    title: subject.title,
    status: answer.status,
    responseNote: answer.note,
    version: answer.version,
    via: 'client_portal',
    contactId: answer.who.contactId,
    contactName: answer.who.name,
  }
}
