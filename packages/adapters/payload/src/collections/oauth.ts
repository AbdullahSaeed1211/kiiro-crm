import { COLLECTIONS } from '../contracts/names'
import { ADMIN_GROUPS, epochMs, relationshipTo, selectOf, spikeCollection, stringListField, textField } from './fields'

/** MCP clients registered through RFC 7591 dynamic registration; public clients, so no secret is kept. */
export const oauthClientsCollection = spikeCollection({
  slug: COLLECTIONS.oauthClients,
  admin: { group: ADMIN_GROUPS.system, hidden: true, useAsTitle: 'clientName' },
  fields: [
    textField('clientId', { required: true, unique: true, index: true, maxLength: 80 }),
    textField('clientName', { required: true, maxLength: 80 }),
    stringListField('redirectUris'),
    epochMs('issuedAt', { required: true, index: true }),
  ],
})

/** One OAuth consent and the code, access and refresh tokens issued from it; only SHA-256 hashes are stored. */
export const oauthGrantsCollection = spikeCollection({
  slug: COLLECTIONS.oauthGrants,
  admin: { group: ADMIN_GROUPS.system, hidden: true, useAsTitle: 'clientName' },
  fields: [
    textField('clientId', { required: true, index: true, maxLength: 80 }),
    textField('clientName', { required: true, maxLength: 80 }),
    relationshipTo('user', COLLECTIONS.users, { required: true, index: true }),
    relationshipTo('approvedBy', COLLECTIONS.users, { required: true, index: true }),
    selectOf('scope', ['full_access', 'read_only'], { required: true }),
    textField('resource', { maxLength: 2000 }),
    textField('redirectUri', { required: true, maxLength: 2000 }),
    textField('codeChallenge', { required: true, maxLength: 64 }),
    textField('codeHash', { required: true, maxLength: 64 }),
    epochMs('codeExpiresAt', { required: true }),
    epochMs('codeUsedAt'),
    textField('accessHash', { index: true, maxLength: 64 }),
    epochMs('accessExpiresAt'),
    textField('refreshHash', { maxLength: 64 }),
    epochMs('refreshExpiresAt'),
    // Space-separated hashes of rotated refresh tokens; presenting one again revokes the grant.
    textField('retiredRefreshHashes', { maxLength: 1400 }),
    epochMs('revokedAt'),
  ],
})
