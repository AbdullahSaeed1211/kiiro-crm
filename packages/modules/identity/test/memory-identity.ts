import { asId, ok, type Id } from '@ops/kernel'
import { can, type Actor, type Role } from '@ops/platform'
import type { IdentityDeps, IdentityRepository, InvitationRecord } from '../src/ports'

// member lookups and agent creation over a role map; agents are tracked by id
function memberStore(roles: Map<Id, Role>): Pick<IdentityRepository, 'getMember' | 'createAgent'> {
  const agents = new Set<Id>()
  return {
    getMember: (id) => {
      const role = roles.get(id)
      const kind = agents.has(id) ? ('agent' as const) : ('human' as const)
      return Promise.resolve(role === undefined ? undefined : { role, kind, active: true })
    },
    createAgent: () => {
      const id = asId(`agent-${String(agents.size + 1)}`)
      agents.add(id)
      roles.set(id, 'staff')
      return Promise.resolve(ok({ id }))
    },
  }
}

/** In-memory membership store for command tests; invitations keep their stored hash for inspection. */
export function memoryIdentity(actor: Actor) {
  const invitations = new Map<Id, InvitationRecord & { tokenHash: string }>()
  const roles = new Map<Id, Role>([[actor.id, actor.role]])
  let sequence = 0
  const repo: IdentityRepository = {
    memberExistsWithEmail: () => Promise.resolve(false),
    pendingInvitationExists: (email) =>
      Promise.resolve([...invitations.values()].some((row) => row.email === email && row.status === 'pending')),
    createInvitation: (draft) => {
      sequence += 1
      const id = asId(`invitation-${String(sequence)}`)
      invitations.set(id, { id, email: draft.email, role: draft.role, status: 'pending', tokenHash: draft.tokenHash })
      return Promise.resolve(ok(undefined))
    },
    getInvitation: (id) => Promise.resolve(invitations.get(id)),
    revokeInvitation: (id) => {
      const row = invitations.get(id)
      if (row !== undefined) invitations.set(id, { ...row, status: 'revoked' })
      return Promise.resolve(ok(undefined))
    },
    ...memberStore(roles),
    updateMember: () => Promise.resolve(ok(undefined)),
    saveGroup: () => Promise.resolve(ok(undefined)),
    deleteGroup: () => Promise.resolve(ok(undefined)),
  }
  let tokens = 0
  const deps: IdentityDeps = {
    actor,
    can,
    repo,
    now: () => 1_800_000_000_000,
    newToken: () => {
      tokens += 1
      return Promise.resolve({ token: `token-${String(tokens)}`, tokenHash: `hash-${String(tokens)}` })
    },
  }
  return { deps, invitations }
}
