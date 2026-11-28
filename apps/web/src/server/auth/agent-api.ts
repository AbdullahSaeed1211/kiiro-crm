import type { Result } from '@ops/kernel'
import { createAgent, mintMemberToken, revokeMemberToken } from '@ops/module-identity'
import { recordAuditEvent } from '../audit/record'
import { identityDeps, type RequestContext } from '../container'
import { memberTokenStore } from './api-tokens'

// identity deps plus the API token store, for the member token commands
export async function memberTokenDeps(context: RequestContext) {
  return { ...(await identityDeps(context)), tokens: memberTokenStore(context.payload) }
}

// runs a command and audits it only when it succeeded
async function audited<T>(
  context: RequestContext,
  run: Promise<Result<T>>,
  event: (value: T) => { verb: string; summary: string; data: Record<string, unknown> },
): Promise<Result<T>> {
  const result = await run
  if (result.ok) await recordAuditEvent(context, event(result.value))
  return result
}

export async function createAgentMember(context: RequestContext, body: unknown) {
  return audited(context, createAgent(await identityDeps(context), body), (agent) => ({
    verb: 'agent.created',
    summary: agent.name,
    data: { agentId: agent.id },
  }))
}

export async function mintTokenForMember(context: RequestContext, memberId: string, body: { name: string }) {
  return audited(context, mintMemberToken(await memberTokenDeps(context), { ...body, memberId }), (made) => ({
    verb: 'token.created',
    summary: body.name,
    data: { memberId, tokenId: made.id },
  }))
}

export async function revokeTokenForMember(context: RequestContext, memberId: string, tokenId: string) {
  return audited(context, revokeMemberToken(await memberTokenDeps(context), { memberId, tokenId }), () => ({
    verb: 'token.revoked',
    summary: tokenId,
    data: { memberId, tokenId },
  }))
}
