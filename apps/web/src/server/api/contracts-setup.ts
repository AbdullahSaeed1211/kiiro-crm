import { issuePortalLinkSchema } from '@ops/module-billing'
import { playbooksSchema } from '@ops/module-work'
import type { ApiContract } from './contract-types'

/** Setup surfaces: workflows (read), playbooks, client portal links and the record CSV export. */
export const SETUP_CONTRACTS = {
  'workflows.list': {
    method: 'GET',
    path: '/api/v1/workflows',
    summary:
      'Every workflow with its stages: {workflows:[{id,recordType,name,defaultStageId,stages:[{id,name,category,color,position,probability?,requiredFields?}]}]}. Any signed-in role.',
    success: 200,
  },
  'playbooks.list': {
    method: 'GET',
    path: '/api/v1/playbooks',
    summary: 'The onboarding playbooks, each with its tasks. Owners and managers only.',
    success: 200,
  },
  'playbooks.replace': {
    method: 'PUT',
    path: '/api/v1/playbooks',
    summary:
      'Replace the whole set of onboarding playbooks; at most one has onDealWon. Owners and managers only; returns the saved set.',
    body: playbooksSchema,
    success: 200,
  },
  'billing.portalLinks': {
    method: 'GET',
    path: '/api/v1/billing/portal-links',
    summary:
      'Client portal links sent for a company, newest first, with state active, expired or revoked; never the address. Owners and managers only.',
    query: [{ name: 'organizationId', description: 'The company id (required).' }],
    success: 200,
  },
  'billing.portalIssue': {
    method: 'POST',
    path: '/api/v1/billing/portal-links',
    summary:
      'Create a client portal link for a contact with a company and an email. Sends no email; the link address is returned once, as url. Owners and managers only.',
    body: issuePortalLinkSchema,
    success: 201,
  },
  'billing.portalRevoke': {
    method: 'DELETE',
    path: '/api/v1/billing/portal-links/:id',
    summary: 'Stop a client portal link from working. Revoking a revoked link succeeds. Owners and managers only.',
    success: 200,
  },
  'export.records': {
    method: 'GET',
    path: '/api/v1/export/:recordType',
    summary:
      'Download organizations, contacts, leads, deals, tasks or projects (recordType is the plural) as CSV, without archived records. Owners and managers only.',
    returns: 'csv',
    success: 200,
  },
} satisfies Record<string, ApiContract>
