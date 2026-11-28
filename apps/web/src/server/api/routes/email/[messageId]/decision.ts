import config from '@payload-config'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { createApprovalStore } from '@ops/adapter-payload'
import { createJsonLogger } from '@ops/kernel'
import { decideSend, rejectSendSchema, type SendDecision } from '@ops/module-mail'
import { getPayload, type Payload } from 'payload'
import { authenticate, readOnlyRejection, type AuthContext } from '../../../../collaboration/auth'
import { canReadParent } from '../../../../collaboration/parents'
import { badRequest, forbidden, unauthorized } from '../../../../collaboration/responses'
import { failure, success } from '../../../respond'
import { deliverApproved, prepareApproved, storedEmailInput } from '../send/route'
import { prepareApprovedText, sendQueued } from '../../sms/send/route'

interface Params {
  readonly params: Promise<{ messageId: string }>
}

type Row = Record<string, unknown>

const logger = createJsonLogger()
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const isText = (row: Row): boolean => text(row.messageId).startsWith('sms-queued-')

async function reasonOf(request: Request): Promise<string | undefined | Response> {
  const body: unknown = await request.json().catch(() => ({}))
  const parsed = rejectSendSchema.safeParse(body)
  return parsed.success ? parsed.data.reason : badRequest(parsed.error.issues[0]?.message ?? 'The request is invalid.')
}

/** The waiting message, or the response that explains why there is none to decide. */
async function loadWaiting(payload: Payload, context: AuthContext, id: string): Promise<Row | Response> {
  const found = await payload.find({
    collection: 'emailMessages',
    where: { id: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const row = found.docs.at(0) as unknown as Row | undefined
  if (row?.direction !== 'outbound') return failure('NOT_FOUND', 'Not found.')
  const record = { recordType: text(row.recordType), recordId: text(row.recordId) }
  if (!(await canReadParent(payload, context, record))) return failure('NOT_FOUND', 'Not found.')
  return row.status === 'pending_approval' ? row : failure('CONFLICT', 'Nothing is waiting for approval here.')
}

type Release = () => Promise<Response>

/** Runs every check a normal send makes before anything is claimed, so a failure leaves the message waiting. */
async function prepare(payload: Payload, context: AuthContext, row: Row): Promise<Release | Response> {
  const { env } = await getCloudflareContext({ async: true })
  const id = text(row.id)
  if (isText(row)) {
    const fields = { recordType: text(row.recordType), recordId: text(row.recordId), body: text(row.textBody) }
    const sms = await prepareApprovedText({ payload, context, env }, fields)
    return sms instanceof Response ? sms : () => sendQueued(sms, id)
  }
  const input = storedEmailInput(row)
  if (input === undefined) return badRequest('This message can no longer be sent.')
  const email = await prepareApproved({ payload, context, env }, input)
  return email instanceof Response ? email : () => deliverApproved(email, id, text(row.messageId))
}

/** The signed-in owner or manager, or the response that refuses everyone else, a read-only token included. */
async function approverOf(payload: Payload, request: Request): Promise<AuthContext | Response> {
  const readOnly = await readOnlyRejection(payload, request)
  if (readOnly !== undefined) return readOnly
  const context = await authenticate(payload, request)
  if (context === null) return unauthorized()
  return context.role === 'staff' || context.user.kind === 'agent' ? forbidden() : context
}

/** Claims the waiting message for this decision, then sends it when approved; the loser of a race gets a 409. */
async function settle(
  { payload, context, row }: { payload: Payload; context: AuthContext; row: Row },
  decision: { readonly kind: SendDecision; readonly reason: string | undefined },
): Promise<Response> {
  const release = decision.kind === 'approve' ? await prepare(payload, context, row) : undefined
  if (release instanceof Response) return release
  const id = text(row.id)
  const onActivityError = (error: unknown) => {
    logger.error('send decision activity failed', { messageId: id, error: String(error) })
  }
  const decided = await decideSend(
    { store: createApprovalStore(payload), now: Date.now(), onActivityError },
    {
      id,
      decision: decision.kind,
      by: context.id,
      ...(decision.reason === undefined ? {} : { reason: decision.reason }),
    },
  )
  if (!decided.ok) return failure(decided.error.code, decided.error.message)
  return release === undefined ? success({ status: 'rejected', id }) : release()
}

/** An owner or manager approves or rejects an email or text an agent left waiting; the first decision wins. */
export async function decide(request: Request, { params }: Params, kind: SendDecision): Promise<Response> {
  const payload = await getPayload({ config })
  const context = await approverOf(payload, request)
  if (context instanceof Response) return context
  const reason = kind === 'reject' ? await reasonOf(request) : undefined
  if (reason instanceof Response) return reason
  const row = await loadWaiting(payload, context, (await params).messageId)
  return row instanceof Response ? row : settle({ payload, context, row }, { kind, reason })
}
