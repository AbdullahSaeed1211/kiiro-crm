import { rejectSendSchema } from '@ops/module-mail'
import type { ApiContract } from './contract-types'

// Agent email and text sends wait for an owner or manager (spec §12.3).
export const APPROVAL_CONTRACTS = {
  'approvals.list': {
    method: 'GET',
    path: '/api/v1/approvals',
    summary:
      'Agent emails and texts waiting for a decision, oldest first: {approvals:[{id,kind,recordType,recordId,from,to,subject,text,requestedBy,requestedAt}]}. Owner or manager only; records you cannot read are left out.',
    query: [
      {
        name: 'limit',
        description: 'Rows to return, 1 to 100.',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
      },
    ],
    success: 200,
  },
  'email.approve': {
    method: 'POST',
    path: '/api/v1/email/:messageId/approve',
    summary:
      'Send an email or text an agent left waiting, after the same checks as a normal send. Owner or manager only; the first decision wins and a decided message answers 409. Returns {status,id}: sent (201) or the send failure.',
    success: 201,
  },
  'email.reject': {
    method: 'POST',
    path: '/api/v1/email/:messageId/reject',
    summary:
      'Refuse an email or text an agent left waiting, with an optional reason. Owner or manager only; the first decision wins and a decided message answers 409. Returns {status:"rejected",id}.',
    body: rejectSendSchema,
    success: 200,
  },
} as const satisfies Readonly<Record<string, ApiContract>>
