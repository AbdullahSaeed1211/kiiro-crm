import { createAgentSchema, mintTokenSchema } from '@ops/module-identity'

export const AGENT_CONTRACTS = {
  'me.get': {
    method: 'GET',
    path: '/api/v1/me',
    summary: 'Who this session or token acts as: id, name, role, kind (human or agent) and whether it is read-only.',
    success: 200,
  },
  'capabilities.get': {
    method: 'GET',
    path: '/api/v1/capabilities',
    summary: 'What the caller may do here: its identity, allowed areas, enabled features and API limits.',
    success: 200,
  },
  'members.agent.create': {
    method: 'POST',
    path: '/api/v1/members/agent',
    summary: 'Create a token-only staff agent; returns {id, name, kind}. Owners only.',
    body: createAgentSchema,
    success: 201,
  },
  'members.tokens.list': {
    method: 'GET',
    path: '/api/v1/members/:id/tokens',
    summary: 'List an agent’s (or your own) API tokens without secrets. Owners only.',
    success: 200,
  },
  'members.tokens.create': {
    method: 'POST',
    path: '/api/v1/members/:id/tokens',
    summary: 'Make an API token for an agent or yourself; the secret is returned once. Owners only.',
    body: mintTokenSchema.omit({ memberId: true }),
    success: 201,
  },
  'members.tokens.revoke': {
    method: 'DELETE',
    path: '/api/v1/members/:id/tokens/:tokenId',
    summary: 'Revoke an API token; it stops working at once. Owners only.',
    success: 200,
  },
} as const
