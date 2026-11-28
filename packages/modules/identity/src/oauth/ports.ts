import type { Id, Result } from '@ops/kernel'
import type { Role } from '@ops/platform'

/** Access an MCP client may ask for; `read_only` makes every request it sends read-only. */
export type OAuthScope = 'full_access' | 'read_only'

/** RFC 6749 / 7591 error codes this server returns. */
export type OAuthErrorCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'unsupported_grant_type'
  | 'unsupported_response_type'
  | 'invalid_scope'
  | 'invalid_target'
  | 'access_denied'
  | 'invalid_redirect_uri'
  | 'invalid_client_metadata'
  | 'temporarily_unavailable'

/** A protocol failure; `description` is safe to show to the client and never holds a secret. */
export interface OAuthError {
  readonly code: OAuthErrorCode
  readonly description: string
}

/** Outcome of a protocol step. */
export type OAuthResult<T> = Result<T, OAuthError>

/** A dynamically registered public client. */
export interface OAuthClient {
  readonly clientId: string
  readonly clientName: string
  readonly redirectUris: readonly string[]
  readonly createdAt: number
}

/** One consent: its single-use code, and the access and refresh tokens issued from it. Only hashes are stored. */
export interface OAuthGrant {
  readonly id: Id
  /** Opaque compare-and-set version; any write changes it. */
  readonly version: string
  readonly clientId: string
  readonly clientName: string
  /** The person the tokens act as: the approver, or an agent member an owner chose. */
  readonly userId: Id
  readonly approvedBy: Id
  readonly scope: OAuthScope
  readonly resource: string | null
  readonly redirectUri: string
  readonly codeChallenge: string
  readonly codeHash: string
  readonly codeExpiresAt: number
  readonly codeUsedAt: number | null
  readonly accessHash: string | null
  readonly accessExpiresAt: number | null
  readonly refreshHash: string | null
  readonly refreshExpiresAt: number | null
  readonly retiredRefreshHashes: readonly string[]
  readonly revokedAt: number | null
  readonly createdAt: number
}

/** A new grant, created when a person approves the consent screen. */
export type OAuthGrantDraft = Pick<
  OAuthGrant,
  | 'clientId'
  | 'clientName'
  | 'userId'
  | 'approvedBy'
  | 'scope'
  | 'resource'
  | 'redirectUri'
  | 'codeChallenge'
  | 'codeHash'
  | 'codeExpiresAt'
>

/** Token columns a code exchange or refresh writes. */
export type OAuthGrantPatch = Partial<
  Pick<
    OAuthGrant,
    'codeUsedAt' | 'accessHash' | 'accessExpiresAt' | 'refreshHash' | 'refreshExpiresAt' | 'retiredRefreshHashes'
  >
>

/** Persistence for clients and grants; one tenant database is one authorization server. */
export interface OAuthStore {
  countClients(): Promise<number>
  /** Deletes clients created before `createdBefore` that never received a grant. */
  pruneUnusedClients(createdBefore: number): Promise<void>
  createClient(client: OAuthClient): Promise<void>
  findClient(clientId: string): Promise<OAuthClient | undefined>
  createGrant(draft: OAuthGrantDraft): Promise<Id>
  getGrant(id: string): Promise<OAuthGrant | undefined>
  findGrantByAccessHash(hash: string): Promise<OAuthGrant | undefined>
  /** Compare-and-set on `version`; false when another writer changed the grant first. */
  updateGrant(id: Id, version: string, patch: OAuthGrantPatch): Promise<boolean>
  /** Revokes unconditionally and clears every token hash so nothing issued from the grant works again. */
  revokeGrant(id: Id, at: number): Promise<void>
  /** Live grants that act as, or were approved by, one person. */
  listGrantsFor(userId: Id): Promise<OAuthGrant[]>
  userIsActive(userId: Id): Promise<boolean>
  /** Active agent members (users with `kind: 'agent'`); empty where the field does not exist yet. */
  agentMembers(): Promise<readonly OAuthMember[]>
}

/** A member an owner may connect an app as. */
export interface OAuthMember {
  readonly id: Id
  readonly name: string
}

/** The person approving consent or managing connected apps. */
export interface OAuthPerson {
  readonly id: Id
  readonly role: Role
}

/** Everything the OAuth steps need. */
export interface OAuthDeps {
  readonly store: OAuthStore
  readonly now: () => number
  /** Issuer identifier: this tenant's origin, without a trailing slash. */
  readonly issuer: string
}
