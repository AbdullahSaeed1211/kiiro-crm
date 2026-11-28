import { asId, type Id } from '@ops/kernel'
import type {
  OAuthClient,
  OAuthGrant,
  OAuthGrantDraft,
  OAuthGrantPatch,
  OAuthMember,
  OAuthScope,
  OAuthStore,
} from '@ops/module-identity'
import type { CollectionSlug, Payload, Where } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { setColumns, writeIfUnchanged } from './conditional-write'
import { fieldOf, idOf, numberOf, textOf, type Doc } from './documents'

const CLIENTS = COLLECTIONS.oauthClients as CollectionSlug
const GRANTS = COLLECTIONS.oauthGrants as CollectionSlug
const USERS = COLLECTIONS.users as CollectionSlug

// Apps augment Payload with generated per-collection types the adapter cannot know, so this store uses a loose view.
interface LoosePayload {
  find(options: Readonly<Record<string, unknown>>): Promise<{ docs: Doc[]; totalDocs: number }>
  count(options: Readonly<Record<string, unknown>>): Promise<{ totalDocs: number }>
  create(options: Readonly<Record<string, unknown>>): Promise<Doc>
  delete(options: Readonly<Record<string, unknown>>): Promise<unknown>
}

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

function toClient(doc: Doc): OAuthClient | undefined {
  const clientId = textOf(doc, 'clientId')
  const clientName = textOf(doc, 'clientName')
  if (clientId === undefined || clientName === undefined) return undefined
  const createdAt = numberOf(doc, 'issuedAt') ?? 0
  return { clientId, clientName, redirectUris: stringList(fieldOf(doc, 'redirectUris')), createdAt }
}

const required = (doc: Doc, key: string): string => {
  const value = textOf(doc, key) ?? idOf(fieldOf(doc, key))
  if (value === undefined) throw new Error(`OAuth grant has no ${key}`)
  return value
}

function toGrant(doc: Doc): OAuthGrant {
  const retired = textOf(doc, 'retiredRefreshHashes') ?? ''
  return {
    id: asId(required(doc, 'id')),
    version: required(doc, 'updatedAt'),
    clientId: required(doc, 'clientId'),
    clientName: required(doc, 'clientName'),
    userId: asId(required(doc, 'user')),
    approvedBy: asId(required(doc, 'approvedBy')),
    scope: textOf(doc, 'scope') === 'read_only' ? 'read_only' : ('full_access' satisfies OAuthScope),
    resource: textOf(doc, 'resource') ?? null,
    redirectUri: required(doc, 'redirectUri'),
    codeChallenge: required(doc, 'codeChallenge'),
    codeHash: required(doc, 'codeHash'),
    codeExpiresAt: numberOf(doc, 'codeExpiresAt') ?? 0,
    codeUsedAt: numberOf(doc, 'codeUsedAt'),
    accessHash: textOf(doc, 'accessHash') ?? null,
    accessExpiresAt: numberOf(doc, 'accessExpiresAt'),
    refreshHash: textOf(doc, 'refreshHash') ?? null,
    refreshExpiresAt: numberOf(doc, 'refreshExpiresAt'),
    retiredRefreshHashes: retired === '' ? [] : retired.split(' '),
    revokedAt: numberOf(doc, 'revokedAt'),
    createdAt: Date.parse(required(doc, 'createdAt')),
  }
}

/** A version strictly after `previous`, so two writes in one millisecond still differ. */
const nextVersion = (previous: string): string =>
  new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString()

function columnsOf(patch: OAuthGrantPatch): Record<string, unknown> {
  const { retiredRefreshHashes, ...rest } = patch
  return retiredRefreshHashes === undefined ? rest : { ...rest, retiredRefreshHashes: retiredRefreshHashes.join(' ') }
}

const BASE = { depth: 0, overrideAccess: true } as const

async function findOne(db: LoosePayload, collection: CollectionSlug, where: Where): Promise<Doc | undefined> {
  return (await db.find({ ...BASE, collection, where, limit: 1, pagination: false })).docs[0]
}

async function pruneUnused(db: LoosePayload, createdBefore: number): Promise<void> {
  const where: Where = { issuedAt: { less_than: createdBefore } }
  const old = await db.find({ ...BASE, collection: CLIENTS, where, limit: 100 })
  const ids = old.docs.flatMap((doc) => textOf(doc, 'clientId') ?? [])
  if (ids.length === 0) return
  const used = await db.find({ ...BASE, collection: GRANTS, where: { clientId: { in: ids } }, pagination: false })
  const keep = new Set(used.docs.map((doc) => textOf(doc, 'clientId')))
  const unused = ids.filter((id) => !keep.has(id))
  if (unused.length > 0) await db.delete({ ...BASE, collection: CLIENTS, where: { clientId: { in: unused } } })
}

function clientMethods(db: LoosePayload) {
  return {
    countClients: async () => (await db.count({ ...BASE, collection: CLIENTS })).totalDocs,
    pruneUnusedClients: (createdBefore: number) => pruneUnused(db, createdBefore),
    createClient: async (client: OAuthClient) => {
      const { createdAt, redirectUris, ...rest } = client
      await db.create({
        ...BASE,
        collection: CLIENTS,
        data: { ...rest, redirectUris: [...redirectUris], issuedAt: createdAt },
      })
    },
    findClient: async (clientId: string) => {
      const doc = await findOne(db, CLIENTS, { clientId: { equals: clientId } })
      return doc === undefined ? undefined : toClient(doc)
    },
  }
}

async function grantWhere(db: LoosePayload, where: Where): Promise<OAuthGrant | undefined> {
  const doc = await findOne(db, GRANTS, where)
  return doc === undefined ? undefined : toGrant(doc)
}

async function listGrantsFor(db: LoosePayload, userId: Id): Promise<OAuthGrant[]> {
  const mine: Where = { or: [{ user: { equals: userId } }, { approvedBy: { equals: userId } }] }
  const where: Where = { and: [{ revokedAt: { exists: false } }, mine] }
  const page = await db.find({ ...BASE, collection: GRANTS, where, sort: '-createdAt', limit: 100 })
  return page.docs.map(toGrant)
}

function grantMethods(payload: Payload, db: LoosePayload) {
  return {
    createGrant: async (draft: OAuthGrantDraft) => {
      const { userId, approvedBy, ...rest } = draft
      const doc = await db.create({ ...BASE, collection: GRANTS, data: { ...rest, user: userId, approvedBy } })
      return asId(required(doc, 'id'))
    },
    getGrant: (id: string) => grantWhere(db, { id: { equals: id } }),
    findGrantByAccessHash: (hash: string) => grantWhere(db, { accessHash: { equals: hash } }),
    updateGrant: (id: Id, version: string, patch: OAuthGrantPatch) =>
      writeIfUnchanged(payload, {
        collection: GRANTS,
        id,
        expectedUpdatedAt: version,
        updatedAt: nextVersion(version),
        data: columnsOf(patch),
      }),
    revokeGrant: async (id: Id, at: number) => {
      const data = { revokedAt: at, accessHash: null, refreshHash: null, updatedAt: new Date().toISOString() }
      await setColumns(payload, { collection: GRANTS, id, data })
    },
    listGrantsFor: (userId: Id) => listGrantsFor(db, userId),
  }
}

async function agentMembers(db: LoosePayload): Promise<readonly OAuthMember[]> {
  try {
    const where: Where = { and: [{ kind: { equals: 'agent' } }, { active: { equals: true } }] }
    const page = await db.find({ ...BASE, collection: USERS, where, limit: 50 })
    return page.docs.flatMap((doc) => {
      const id = idOf(fieldOf(doc, 'id'))
      return id === undefined ? [] : [{ id, name: textOf(doc, 'name') ?? textOf(doc, 'email') ?? id }]
    })
  } catch {
    // Until agent members exist, the users collection has no `kind` field and the query is rejected.
    return []
  }
}

/** OAuth clients and grants in the tenant database, as system work. */
export function createOAuthStore(payload: Payload): OAuthStore {
  const db = payload as unknown as LoosePayload
  return {
    ...clientMethods(db),
    ...grantMethods(payload, db),
    userIsActive: async (userId) => {
      const doc = await findOne(db, USERS, { id: { equals: userId } })
      return doc !== undefined && fieldOf(doc, 'active') === true
    },
    agentMembers: () => agentMembers(db),
  }
}
