import type { ApprovalStore } from '@ops/module-mail'
import type { Payload } from 'payload'
import { COLLECTIONS } from '../../contracts/names'
import { writeIfColumnEquals } from '../conditional-write'
import { mailMessage } from './messages'
import { findOne, loose } from './shared'

/** Decides a waiting message with one guarded UPDATE, so two approvers cannot both win. */
export function createApprovalStore(payload: Payload): ApprovalStore {
  return {
    decidePending: async (write) => {
      const won = await writeIfColumnEquals(payload, {
        collection: COLLECTIONS.emailMessages,
        id: write.id,
        column: 'status',
        expected: 'pending_approval',
        data: {
          status: write.status,
          decidedBy: write.by,
          decidedAt: write.at,
          decisionReason: write.reason ?? null,
        },
      })
      if (!won) return undefined
      const doc = await findOne(payload, COLLECTIONS.emailMessages, { id: { equals: write.id } })
      return doc === undefined ? undefined : mailMessage(doc)
    },
    recordDecision: async (input) => {
      await loose(payload).create({
        collection: COLLECTIONS.activity,
        data: {
          recordType: input.record.type,
          recordId: input.record.id,
          verb: input.decision === 'approve' ? 'email.approved' : 'email.rejected',
          actor: input.by,
          data: { messageId: input.id, ...(input.reason === undefined ? {} : { reason: input.reason }) },
          sourceKey: `send-decision:${input.id}`,
          occurredAt: input.at,
        },
        depth: 0,
        overrideAccess: true,
      })
    },
  }
}
