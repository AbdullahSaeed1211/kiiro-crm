import { asId } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import type { Actor, Role } from '../../src/contracts/access'
import { capabilityFlags, type CapabilityFlags } from '../../src/permissions/capabilities'

function actor(role: Role, overrides: Partial<Actor> = {}): Actor {
  return { id: asId(`${role}-1`), role, groupIds: [], reportIds: [], active: true, ...overrides }
}

const WRITES: readonly (keyof CapabilityFlags)[] = [
  'manageMembers',
  'manageSettings',
  'billing',
  'archiveRestore',
  'importExport',
  'assignWork',
  'createRecords',
  'claimQueue',
  'sendEmail',
  'sendSms',
  'placeCalls',
]

describe('capabilityFlags', () => {
  it.each<Role>(['owner', 'manager', 'staff'])('a read-only %s actor never gets a write capability', (role) => {
    const flags = capabilityFlags({ actor: actor(role), kind: 'agent', readOnly: true })
    expect(WRITES.filter((name) => flags[name])).toEqual([])
  })

  it('keeps the read capabilities for a read-only manager', () => {
    const flags = capabilityFlags({ actor: actor('manager'), kind: 'human', readOnly: true })
    expect(flags.reports && flags.seeTeam).toBe(true)
  })

  it('gives an owner every capability except the queue, which is for agents', () => {
    const flags = capabilityFlags({ actor: actor('owner'), kind: 'human', readOnly: false })
    expect(Object.entries(flags).filter(([, on]) => !on)).toEqual([['claimQueue', false]])
  })

  it('gives staff no management capability and only agents the queue', () => {
    const human = capabilityFlags({ actor: actor('staff'), kind: 'human', readOnly: false })
    const agent = capabilityFlags({ actor: actor('staff'), kind: 'agent', readOnly: false })
    const managing = [human.manageMembers, human.manageSettings, human.billing, human.reports, human.seeTeam]
    expect(managing).toEqual([false, false, false, false, false])
    expect([human.claimQueue, agent.claimQueue, agent.createRecords]).toEqual([false, true, true])
  })

  it('lets a manager manage staff but not settings', () => {
    const flags = capabilityFlags({ actor: actor('manager'), kind: 'human', readOnly: false })
    expect([flags.manageMembers, flags.manageSettings, flags.billing]).toEqual([true, false, true])
  })

  it('gives an inactive actor nothing', () => {
    const flags = capabilityFlags({ actor: actor('owner', { active: false }), kind: 'human', readOnly: false })
    expect(Object.values(flags).some(Boolean)).toBe(false)
  })

  it('limits record creation to the restricted record types', () => {
    const none = capabilityFlags({ actor: actor('staff', { recordTypes: [] }), kind: 'human', readOnly: false })
    expect(none.createRecords).toBe(false)
  })
})
