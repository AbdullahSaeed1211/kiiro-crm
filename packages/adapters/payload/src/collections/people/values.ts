import type { Role, WorkProfile } from '@ops/platform'

export const PEOPLE_COLLECTIONS = {
  users: 'users',
  groups: 'groups',
  invitations: 'invitations',
  notificationPrefs: 'notificationPrefs',
} as const

export const PEOPLE_ROLE_VALUES = ['owner', 'manager', 'staff'] as const satisfies readonly Role[]
export const WORK_PROFILE_VALUES = ['sales', 'delivery', 'consultant'] as const satisfies readonly WorkProfile[]
export const MEMBER_KIND_VALUES = ['human', 'agent'] as const
export const INVITATION_STATUS_VALUES = ['pending', 'accepting', 'accepted', 'revoked', 'expired'] as const
export const NOTIFICATION_PREF_TYPES = [
  'assigned',
  'mentioned',
  'due_soon',
  'overdue',
  'digest',
  'intake_received',
  'email_received',
  'invitation_accepted',
  'stalled',
  'automation',
] as const
