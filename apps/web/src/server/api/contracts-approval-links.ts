import { sendContentApprovalBodySchema, sendForApprovalSchema } from '@ops/module-work'

/** Client approval of deliverables: list them with their answers, and send one to the client. */
export const APPROVAL_LINK_CONTRACTS = {
  'projects.deliverables.list': {
    method: 'GET',
    path: '/api/v1/projects/:id/deliverables',
    summary:
      'A project’s deliverables, newest first, with status, sentAt, respondedAt, responseNote and who answered: {deliverables:[...]}.',
    success: 200,
  },
  'deliverables.sendForApproval': {
    method: 'POST',
    path: '/api/v1/deliverables/:id/send-for-approval',
    summary:
      'Email a client contact a private link to approve a deliverable or ask for changes, and mark it sent; with dryRun: true it returns the email it would send and sends nothing.',
    body: sendForApprovalSchema.omit({ deliverableId: true }),
    success: 200,
  },
  'projects.contentApprovals.send': {
    method: 'POST',
    path: '/api/v1/projects/:id/content-approvals',
    summary:
      'Email a client contact one private link to approve a batch of content items, chosen by contentItemIds or by publish month, and mark them awaiting approval; with dryRun: true it returns the email and the items and changes nothing.',
    body: sendContentApprovalBodySchema,
    success: 200,
  },
} as const
