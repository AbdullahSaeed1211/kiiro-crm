import type { TypedUser } from 'payload'
import type { ProductContext } from '../auth/context'
import { canReadParent } from './parents'

const TEXT_PREVIEW = 4000

type Row = Record<string, unknown>
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const refId = (value: unknown): string =>
  text(typeof value === 'object' && value !== null ? Reflect.get(value, 'id') : value)

/** Agent sends waiting for a decision, oldest first; each is one the viewer can read the record of. */
export async function listPendingApprovals(context: ProductContext, limit: number) {
  const found = await context.payload.find({
    collection: 'emailMessages',
    where: { status: { equals: 'pending_approval' } },
    sort: 'occurredAt',
    limit,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req: context.req,
  })
  const viewer = {
    user: { ...context.user, collection: 'users' } as unknown as TypedUser & Row,
    id: String(context.actor.id),
    role: context.actor.role === 'owner' ? ('owner' as const) : ('manager' as const),
  }
  const approvals = []
  for (const row of found.docs as unknown as Row[]) {
    const ref = { recordType: text(row.recordType), recordId: text(row.recordId) }
    if (!(await canReadParent(context.payload, viewer, ref))) continue
    approvals.push({
      id: text(row.id),
      kind: text(row.messageId).startsWith('sms-queued-') ? 'sms' : 'email',
      ...ref,
      from: text(row.from),
      to: Array.isArray(row.to) ? row.to : [],
      subject: text(row.subject),
      text: text(row.textBody).slice(0, TEXT_PREVIEW),
      requestedBy: refId(row.requestedBy) || null,
      requestedAt: typeof row.occurredAt === 'number' ? row.occurredAt : 0,
    })
  }
  return approvals
}
