import type { CollectionConfig, CollectionSlug, Field, RelationshipField } from 'payload'
import { authHooks } from '../../hooks/auth/auth'
import { canUseAdmin } from '../../access/spike-access'
import { ADMIN_GROUPS } from '../fields'
import { peopleAccess, userFieldRead } from './access'
import {
  INVITATION_STATUS_VALUES,
  MEMBER_KIND_VALUES,
  PEOPLE_COLLECTIONS,
  PEOPLE_ROLE_VALUES,
  WORK_PROFILE_VALUES,
} from './values'
import { resetPasswordEmailHtml } from './reset-password-email'

/** Nobody reads or writes these through the API; the sign-in and Profile code use the Local API with `overrideAccess`. */
const noAccess = { read: () => false, create: () => false, update: () => false } as const

/** Second sign-in step (an authenticator app code): the sealed secret, recovery code hashes and the lockout counters. */
const twoFactorFields: Field[] = [
  { name: 'totpSecret', type: 'text', access: noAccess },
  { name: 'totpEnabled', type: 'checkbox', defaultValue: false, access: noAccess },
  { name: 'totpRecovery', type: 'json', defaultValue: [], access: noAccess },
  { name: 'totpFailures', type: 'number', defaultValue: 0, access: noAccess },
  { name: 'totpLockedUntil', type: 'number', access: noAccess },
  // The secret in the user's private calendar feed address; blank when the feed is off.
  { name: 'calendarToken', type: 'text', index: true, access: noAccess },
  // Personal API tokens: name, the SHA-256 of the secret, and when each was made and last used. The secret is never kept.
  { name: 'apiTokens', type: 'json', defaultValue: [], access: noAccess },
]

const relation = (name: string, relationTo: string, options: Record<string, unknown> = {}): RelationshipField =>
  // Generated collection unions lag leaf registration until `payload generate:types` runs.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  ({ name, type: 'relationship', relationTo: relationTo as unknown as CollectionSlug, ...options }) as RelationshipField

const text = (name: string, options: Record<string, unknown> = {}) => ({ name, type: 'text' as const, ...options })
const epoch = (name: string, options: Record<string, unknown> = {}) => ({
  name,
  type: 'number' as const,
  min: 0,
  ...options,
})
function resetUserName(value: unknown): string {
  if (typeof value !== 'object' || value === null || !('name' in value)) return 'Workspace'
  const name = value.name
  return typeof name === 'string' ? name : 'Workspace'
}

type AccessConfig = NonNullable<CollectionConfig['access']>
interface BaseDefinition {
  readonly slug: string
  readonly group: string
  readonly useAsTitle?: string
  readonly fields: CollectionConfig['fields']
  readonly access: AccessConfig
}
const base = ({ slug, group, useAsTitle, fields, access }: BaseDefinition): CollectionConfig => ({
  slug,
  admin: { group, ...(useAsTitle === undefined ? {} : { useAsTitle }) },
  fields,
  access,
  timestamps: true,
  versions: false,
})

export const peopleUsersCollection: CollectionConfig = {
  ...base({
    slug: PEOPLE_COLLECTIONS.users,
    group: ADMIN_GROUPS.people,
    useAsTitle: 'name',
    fields: [
      text('name', { required: true, maxLength: 120 }),
      {
        name: 'workProfile',
        type: 'select',
        options: [...WORK_PROFILE_VALUES],
        defaultValue: 'delivery',
        required: true,
        index: true,
        access: { read: userFieldRead('workProfile') },
      },
      text('avatar', { maxLength: 500, access: { read: userFieldRead('avatar') } }),
      text('invitationId', { maxLength: 120, access: { read: () => false, update: () => false } }),
      {
        name: 'role',
        type: 'select',
        options: [...PEOPLE_ROLE_VALUES],
        required: true,
        defaultValue: 'staff',
        index: true,
        access: { read: userFieldRead('role') },
      },
      { name: 'active', type: 'checkbox', defaultValue: true, index: true, access: { read: userFieldRead('active') } },
      // human members sign in with a password; agents only with API tokens. Set once at creation.
      {
        name: 'kind',
        type: 'select',
        options: [...MEMBER_KIND_VALUES],
        defaultValue: 'human',
        required: true,
        index: true,
        access: { update: () => false },
      },
      text('description', { maxLength: 300 }),
      relation('groups', PEOPLE_COLLECTIONS.groups, { hasMany: true, access: { read: userFieldRead('groups') } }),
      relation('reportsTo', PEOPLE_COLLECTIONS.users, { access: { read: userFieldRead('reportsTo') } }),
      ...twoFactorFields,
    ],
    access: { ...peopleAccess.users, admin: canUseAdmin },
  }),
  auth: {
    tokenExpiration: 604800,
    maxLoginAttempts: 5,
    lockTime: 600000,
    useAPIKey: false,
    forgotPassword: {
      expiration: 3600000,
      generateEmailSubject: (args) => `Reset your ${resetUserName(args?.user)} password`,
      generateEmailHTML: (args) => resetPasswordEmailHtml(args?.req?.payload.config.serverURL ?? '', args?.token ?? ''),
    },
    cookies: { secure: process.env.NODE_ENV === 'production', sameSite: 'Lax' },
  },
  hooks: {
    beforeLogin: [...authHooks.beforeLogin],
    beforeChange: [...authHooks.beforeChange],
    afterOperation: [...authHooks.afterOperation],
    afterError: [...authHooks.afterError],
  },
}

export const peopleGroupsCollection: CollectionConfig = base({
  slug: PEOPLE_COLLECTIONS.groups,
  group: ADMIN_GROUPS.people,
  useAsTitle: 'name',
  fields: [text('name', { required: true, unique: true, index: true, maxLength: 120 })],
  access: {
    read: peopleAccess.groups.read,
    create: peopleAccess.groups.create,
    update: peopleAccess.groups.update,
    delete: peopleAccess.groups.delete,
  },
})

export const invitationsCollection: CollectionConfig = base({
  slug: PEOPLE_COLLECTIONS.invitations,
  group: ADMIN_GROUPS.people,
  useAsTitle: 'email',
  fields: [
    text('tokenHash', { required: true, unique: true, index: true, maxLength: 64 }),
    { name: 'email', type: 'email', required: true, index: true },
    { name: 'role', type: 'select', options: [...PEOPLE_ROLE_VALUES], required: true },
    {
      name: 'status',
      type: 'select',
      options: [...INVITATION_STATUS_VALUES],
      required: true,
      defaultValue: 'pending',
      index: true,
    },
    relation('invitedBy', PEOPLE_COLLECTIONS.users),
    relation('groups', PEOPLE_COLLECTIONS.groups, { hasMany: true }),
    relation('reportsTo', PEOPLE_COLLECTIONS.users),
    epoch('expiresAt', { required: true, index: true }),
    epoch('acceptedAt'),
    text('claimId', { maxLength: 64, index: true }),
    epoch('claimedAt'),
  ],
  access: {
    read: peopleAccess.invitations.read,
    create: peopleAccess.invitations.create,
    update: peopleAccess.invitations.update,
    delete: peopleAccess.invitations.delete,
  },
})

export const notificationPrefsCollection: CollectionConfig = {
  ...base({
    slug: PEOPLE_COLLECTIONS.notificationPrefs,
    group: ADMIN_GROUPS.people,
    fields: [
      relation('user', PEOPLE_COLLECTIONS.users, { required: true, unique: true, index: true }),
      { name: 'channels', type: 'json', required: true, defaultValue: {} },
      text('digestLocalTime', { maxLength: 5 }),
    ],
    access: {
      read: peopleAccess.notificationPrefs.read,
      create: peopleAccess.notificationPrefs.create,
      update: peopleAccess.notificationPrefs.update,
      delete: peopleAccess.notificationPrefs.delete,
    },
  }),
  indexes: [{ fields: ['user'], unique: true }],
}

export const peopleCollections: readonly CollectionConfig[] = [
  peopleUsersCollection,
  peopleGroupsCollection,
  invitationsCollection,
  notificationPrefsCollection,
]
