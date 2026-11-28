import { createNotificationStore } from '@ops/adapter-payload'
import { asId, createJsonLogger } from '@ops/kernel'
import type { Payload, TypedUser } from 'payload'
import type { AuthContext } from '../collaboration/auth'
import { canReadParent } from '../collaboration/parents'

const logger = createJsonLogger()

/** An agent never sends outside the company on its own: its emails and texts wait for an owner or manager. */
export const needsApproval = (context: AuthContext): boolean => context.user.kind === 'agent'

export interface HeldSend {
  readonly id: string
  readonly recordType: string
  readonly recordId: string
  readonly what: string
}

type Row = Record<string, unknown>

/** Whether the person wants in-app automation notices; a person without saved preferences gets them. */
async function wantsNotice(payload: Payload, userId: string): Promise<boolean> {
  const prefs = await payload.find({
    collection: 'notificationPrefs',
    where: { user: { equals: userId } },
    depth: 0,
    limit: 1,
    pagination: false,
    overrideAccess: true,
  })
  const channels: unknown = Reflect.get(prefs.docs.at(0) ?? {}, 'channels')
  const automation: unknown =
    typeof channels === 'object' && channels !== null ? Reflect.get(channels, 'automation') : undefined
  return !(typeof automation === 'object' && automation !== null && Reflect.get(automation, 'inApp') === false)
}

/** Active owners and managers (people, not agents) who can read the record the send belongs to. */
async function approversOf(payload: Payload, held: HeldSend, exceptId: string): Promise<readonly Row[]> {
  const found = await payload.find({
    collection: 'users',
    where: { and: [{ role: { in: ['owner', 'manager'] } }, { active: { equals: true } }] },
    depth: 0,
    limit: 200,
    pagination: false,
    overrideAccess: true,
  })
  const approvers: Row[] = []
  for (const doc of found.docs as unknown as Row[]) {
    const id = String(doc.id)
    if (id === exceptId || doc.kind === 'agent') continue
    const user = { ...doc, collection: 'users' } as unknown as TypedUser & Row
    const role = doc.role === 'owner' ? 'owner' : 'manager'
    if (await canReadParent(payload, { user, id, role }, held)) approvers.push(doc)
  }
  return approvers
}

/** Tells each owner and manager who can see the record that an agent send waits; a failure is logged, never raised. */
export async function holdNotice(payload: Payload, agent: AuthContext, held: HeldSend): Promise<void> {
  try {
    const store = createNotificationStore(payload)
    const name = typeof agent.user.name === 'string' && agent.user.name !== '' ? agent.user.name : agent.user.email
    for (const approver of await approversOf(payload, held, agent.id)) {
      const userId = String(approver.id)
      if (!(await wantsNotice(payload, userId))) continue
      await store.insertIfAbsent({
        userId: asId(userId),
        type: 'automation',
        dedupeKey: `send-approval:${held.id}:${userId}`,
        actorId: asId(agent.id),
        record: { type: held.recordType, id: asId(held.recordId) },
        data: { message: `${name} is waiting for approval to send ${held.what}`, messageId: held.id },
      })
    }
  } catch (error) {
    logger.error('send approval notification failed', {
      messageId: held.id,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    })
  }
}
