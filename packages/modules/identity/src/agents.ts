import { asId, domainError, err, invalidInput, ok, type Id, type Result } from '@ops/kernel'
import type { z } from 'zod'
import type { IdentityDeps, MemberKind, MemberTokenDeps, MemberTokens, MemberTokenSummary } from './ports'
import { createAgentSchema, memberTokenSchema, mintTokenSchema } from './schema'

const DAY_MS = 86_400_000
const ONLY_OWNER = 'Only an owner can manage agents.'

function parse<T>(schema: z.ZodType<T>, input: unknown, message: string): Result<T> {
  const parsed = schema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err(invalidInput(message, parsed.error.issues))
}

const forbidden = (message: string) => err(domainError('FORBIDDEN', message))

// 32 random bits; the store rejects the rare duplicate as a validation failure
function agentEmail(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return `agent-${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}@agents.invalid`
}

/** Creates an active staff-role agent that signs in only with API tokens. Owners only. */
export async function createAgent(
  deps: IdentityDeps,
  input: unknown,
): Promise<Result<{ id: Id; name: string; kind: MemberKind }>> {
  const parsed = parse(createAgentSchema, input, 'Give the agent a name of up to 80 characters.')
  if (!parsed.ok) return parsed
  if (deps.actor.role !== 'owner') return forbidden(ONLY_OWNER)
  const { name, description, groupIds } = parsed.value
  const created = await deps.repo.createAgent({
    name,
    email: agentEmail(),
    description: description ?? '',
    groups: (groupIds ?? []).map(asId),
  })
  return created.ok ? ok({ id: created.value.id, name, kind: 'agent' }) : created
}

/** Owners manage tokens for agents and for themselves only; the member is loaded once. */
async function tokenTarget(deps: MemberTokenDeps, memberId: string): Promise<Result<MemberTokens>> {
  if (deps.actor.role !== 'owner') return forbidden(ONLY_OWNER)
  const tokens = await deps.tokens.forMember(asId(memberId))
  if (tokens === undefined) return err(domainError('NOT_FOUND', 'Member not found.'))
  if (tokens.member.kind !== 'agent' && asId(memberId) !== deps.actor.id)
    return forbidden('Tokens can be made only for agents or yourself.')
  return ok(tokens)
}

/** Makes a token for an agent or the owner; the secret is returned once. */
export async function mintMemberToken(
  deps: MemberTokenDeps,
  input: unknown,
): Promise<Result<{ id: string; token: string }>> {
  const parsed = parse(mintTokenSchema, input, 'Give the token a name of up to 60 characters.')
  if (!parsed.ok) return parsed
  const target = await tokenTarget(deps, parsed.value.memberId)
  if (!target.ok) return target
  const { name, expiresInDays, readOnly } = parsed.value
  const made = await target.value.create({
    name,
    expiresAt: expiresInDays === undefined ? null : deps.now() + expiresInDays * DAY_MS,
    readOnly: readOnly === true,
  })
  return made === null ? err(domainError('CONFLICT', 'This member has 10 tokens already. Revoke one first.')) : ok(made)
}

/** Lists a member's token summaries, newest first. */
export async function listMemberTokens(deps: MemberTokenDeps, input: unknown): Promise<Result<MemberTokenSummary[]>> {
  const parsed = parse(memberTokenSchema, input, 'Member id is required.')
  if (!parsed.ok) return parsed
  const target = await tokenTarget(deps, parsed.value.memberId)
  return target.ok ? ok(target.value.list()) : target
}

/** Revokes one token; it stops working at once. */
export async function revokeMemberToken(deps: MemberTokenDeps, input: unknown): Promise<Result<undefined>> {
  const parsed = parse(memberTokenSchema.required({ tokenId: true }), input, 'Token id is required.')
  if (!parsed.ok) return parsed
  const target = await tokenTarget(deps, parsed.value.memberId)
  if (!target.ok) return target
  return (await target.value.revoke(parsed.value.tokenId))
    ? ok(undefined)
    : err(domainError('NOT_FOUND', 'Token not found.'))
}
