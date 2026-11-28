import type { Actor } from '../contracts/access'
import { can, isManagerUp } from './policy'

/** The answers to "may I?" for the main areas of the workspace. */
export interface CapabilityFlags {
  readonly manageMembers: boolean
  readonly manageSettings: boolean
  readonly billing: boolean
  readonly archiveRestore: boolean
  readonly importExport: boolean
  readonly reports: boolean
  readonly seeTeam: boolean
  readonly assignWork: boolean
  readonly createRecords: boolean
  readonly claimQueue: boolean
  readonly sendEmail: boolean
  readonly sendSms: boolean
  readonly placeCalls: boolean
}

export interface CapabilityInput {
  readonly actor: Actor
  readonly kind: 'human' | 'agent'
  /** A read-only token or grant: it may read but never create, change, send or archive. */
  readonly readOnly: boolean
}

// a staff actor restricted to some record types may only create those
function mayCreate(actor: Actor): boolean {
  const types = actor.role === 'staff' ? actor.recordTypes : undefined
  return types === undefined
    ? can(actor, 'create', { type: 'record' })
    : types.some((type) => can(actor, 'create', { type }))
}

function writeFlags({ actor, kind }: CapabilityInput) {
  const manager = actor.active && isManagerUp(actor)
  return {
    manageMembers: can(actor, 'manage_members', { type: 'users', role: 'staff' }),
    manageSettings: can(actor, 'manage_settings', { type: 'settings' }),
    billing: manager,
    archiveRestore: can(actor, 'delete', { type: 'record' }),
    importExport: manager,
    assignWork: manager,
    createRecords: actor.active && mayCreate(actor),
    claimQueue: actor.active && kind === 'agent',
    sendEmail: actor.active,
    sendSms: actor.active,
    placeCalls: actor.active,
  }
}

/** What the actor may do, from the same rules the commands enforce; a read-only actor gets no write capability. */
export function capabilityFlags(input: CapabilityInput): CapabilityFlags {
  const writes = writeFlags(input)
  const off = input.readOnly
  const gated = Object.fromEntries(Object.entries(writes).map(([name, on]) => [name, on && !off])) as typeof writes
  const manager = input.actor.active && isManagerUp(input.actor)
  return { ...gated, reports: manager, seeTeam: manager }
}
