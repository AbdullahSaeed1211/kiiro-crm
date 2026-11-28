import { asId, type Id } from '@ops/kernel'
import type { OAuthClient, OAuthGrant, OAuthGrantDraft, OAuthStore, RevokeReason, TokenDeps } from '../src/oauth'

const START = 1_800_000_000_000

function newGrant(draft: OAuthGrantDraft, id: Id): OAuthGrant {
  return {
    ...draft,
    id,
    version: '1',
    codeUsedAt: null,
    accessHash: null,
    accessExpiresAt: null,
    refreshHash: null,
    refreshExpiresAt: null,
    retiredRefreshHashes: [],
    revokedAt: null,
    createdAt: START,
  }
}

/** Grant persistence; versions are counters, so a stale compare-and-set fails as the real store does. */
function grantStore(grants: Map<string, OAuthGrant>) {
  const bump = (grant: OAuthGrant, patch: Partial<OAuthGrant>): void => {
    grants.set(grant.id, { ...grant, ...patch, version: String(Number(grant.version) + 1) })
  }
  return {
    createGrant: (draft: OAuthGrantDraft) => {
      const id = asId(`00000000-0000-4000-8000-${String(grants.size + 1).padStart(12, '0')}`)
      grants.set(id, newGrant(draft, id))
      return Promise.resolve(id)
    },
    getGrant: (id: string) => Promise.resolve(grants.get(id)),
    findGrantByAccessHash: (hash: string) =>
      Promise.resolve([...grants.values()].find((grant) => grant.accessHash === hash)),
    updateGrant: (id: Id, version: string, patch: Partial<OAuthGrant>) => {
      const grant = grants.get(id)
      if (grant?.version !== version) return Promise.resolve(false)
      bump(grant, patch)
      return Promise.resolve(true)
    },
    revokeGrant: (id: Id, at: number) => {
      const grant = grants.get(id)
      if (grant !== undefined) bump(grant, { revokedAt: at, accessHash: null, refreshHash: null })
      return Promise.resolve()
    },
    listGrantsFor: (userId: Id) =>
      Promise.resolve([...grants.values()].filter((grant) => grant.userId === userId || grant.approvedBy === userId)),
  }
}

/** In-memory OAuth store and token deps for protocol tests; revocations are recorded with their reason. */
export function memoryOAuth() {
  const clients = new Map<string, OAuthClient>()
  const grants = new Map<string, OAuthGrant>()
  const revocations: { grantId: Id; reason: RevokeReason }[] = []
  const store: OAuthStore = {
    countClients: () => Promise.resolve(clients.size),
    pruneUnusedClients: () => Promise.resolve(),
    createClient: (client) => {
      clients.set(client.clientId, client)
      return Promise.resolve()
    },
    findClient: (clientId) => Promise.resolve(clients.get(clientId)),
    ...grantStore(grants),
    userIsActive: () => Promise.resolve(true),
    agentMembers: () => Promise.resolve([]),
  }
  const deps: TokenDeps = {
    store,
    issuer: 'https://crm.example.test',
    now: () => START,
    onRevoked: (grant, reason) => {
      revocations.push({ grantId: grant.id, reason })
      return Promise.resolve()
    },
  }
  return { deps, grants, revocations }
}
