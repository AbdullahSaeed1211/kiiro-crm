import type { Id, Result } from '@ops/kernel'
import type { Actor, Can, Role, WorkProfile } from '@ops/platform'

/** An invitation as the membership commands read it. */
export interface InvitationRecord {
  readonly id: Id
  readonly email: string
  readonly role: Role
  readonly status: 'pending' | 'accepting' | 'accepted' | 'revoked' | 'expired'
}

/** A member's access fields. */
export interface MemberAccess {
  readonly role: Role
  readonly active: boolean
  readonly workProfile: WorkProfile
  readonly groups: readonly Id[]
  readonly reportsTo: Id | null
}

/** A new pending invitation; only the token hash is stored. */
export interface InvitationDraft {
  readonly tokenHash: string
  readonly email: string
  readonly role: Role
  readonly invitedBy: Id
  readonly expiresAt: number
}

/** Whether a member is a person or a token-only agent. */
export type MemberKind = 'human' | 'agent'

/** What the commands need to know about an existing member. */
export interface MemberSummary {
  readonly role: Role
  readonly kind: MemberKind
  readonly active: boolean
}

/** A new agent member; the store gives it an unusable password. */
export interface AgentDraft {
  readonly name: string
  readonly email: string
  readonly description: string
  readonly groups: readonly Id[]
}

/** Persistence for members, invitations and groups. Writes that the store rejects come back as failures. */
export interface IdentityRepository {
  memberExistsWithEmail(email: string): Promise<boolean>
  pendingInvitationExists(email: string): Promise<boolean>
  createInvitation(draft: InvitationDraft): Promise<Result<undefined>>
  getInvitation(id: Id): Promise<InvitationRecord | undefined>
  revokeInvitation(id: Id): Promise<Result<undefined>>
  getMember(id: Id): Promise<MemberSummary | undefined>
  createAgent(draft: AgentDraft): Promise<Result<{ id: Id }>>
  updateMember(id: Id, access: MemberAccess): Promise<Result<undefined>>
  saveGroup(group: Readonly<{ id?: Id; name: string }>): Promise<Result<undefined>>
  deleteGroup(id: Id): Promise<Result<undefined>>
}

/** A fresh invitation token and the hash that is stored for it. */
export interface InvitationToken {
  readonly token: string
  readonly tokenHash: string
}

/** Everything the membership commands need. */
export interface IdentityDeps {
  readonly actor: Actor
  readonly can: Can
  readonly repo: IdentityRepository
  readonly now: () => number
  readonly newToken: () => Promise<InvitationToken>
}

/** A token as listed; the secret and its hash never leave the store. */
export interface MemberTokenSummary {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly lastUsedAt: number | null
  readonly expiresAt: number | null
  readonly readOnly: boolean
}

/** One loaded member's API tokens; `create` returns null at the per-member limit. */
export interface MemberTokens {
  readonly member: MemberSummary
  list(): MemberTokenSummary[]
  create(draft: Readonly<{ name: string; expiresAt: number | null; readOnly: boolean }>): Promise<{
    id: string
    token: string
  } | null>
  revoke(tokenId: string): Promise<boolean>
}

/** API token storage; `forMember` reads the member once, undefined when there is none. */
export interface MemberTokenStore {
  forMember(memberId: Id): Promise<MemberTokens | undefined>
}

/** Membership deps plus token storage, for the agent token commands. */
export interface MemberTokenDeps extends IdentityDeps {
  readonly tokens: MemberTokenStore
}
