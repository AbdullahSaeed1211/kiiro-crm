import { describe, expect, it } from 'vitest'
import { organizationData } from '../../seed/build'
import { CONTACTS, DEALS, LEADS, ORGANIZATIONS, SOURCES } from '../../seed/crm-data'
import { USERS } from '../../seed/data'

const ids = (keys: readonly string[]): Map<string, string> => new Map(keys.map((key) => [key, `id-${key}`]))
describe('CRM seed data', () => {
  it('keeps CRM lookup choices and pipelines without fabricating client records', () => {
    expect(SOURCES).toEqual(['Website form', 'Referral', 'Ads', 'Social', 'Email', 'Phone/walk-in'])
    expect(LEADS).toEqual([])
    expect(DEALS).toEqual([])
    expect(CONTACTS).toEqual([])
  })

  it('keeps seed keys and titles, emails, and contacts unique', () => {
    expect(new Set(ORGANIZATIONS.map((item) => item.key)).size).toBe(ORGANIZATIONS.length)
    expect(new Set(CONTACTS.map((item) => item.email)).size).toBe(CONTACTS.length)
    expect(new Set(LEADS.map((item) => item.title)).size).toBe(LEADS.length)
    expect(new Set(DEALS.map((item) => item.title)).size).toBe(DEALS.length)
    expect(ORGANIZATIONS.map((item) => item.name)).toEqual([
      'Lakeside Optics',
      'Acme CPA',
      'Summit Law Office',
      'Summit Legal',
      'Acme Gold',
      'Fast Lane',
      'Harbor Homes',
      'Green Leaf',
      'Acme Media',
      'Bright Squad',
    ])
  })

  it('keeps Bright Squad limited to its verified public website', () => {
    expect(ORGANIZATIONS.find((item) => item.key === 'bright-squad')).toMatchObject({
      website: 'https://bright-squad.example.test',
      phone: '',
      email: '',
    })
  })

  it('keeps Acme CPA contact details aligned with its official contact page', () => {
    expect(ORGANIZATIONS.find((item) => item.key === 'acme-cpa')).toMatchObject({
      website: 'https://acme-cpa.example.test',
      phone: '+1 555-0100',
      email: 'file@acme-cpa.example.test',
    })
  })
})

describe('CRM seed builders', () => {
  const users = ids(USERS.map((user) => user.key))
  const sources = ids(SOURCES)

  it('links each supplied organization to the account owner without invented sources', () => {
    const organization = ORGANIZATIONS.at(1)
    if (organization === undefined) throw new Error('missing organization seed')
    expect(organizationData(organization, users, sources)).toMatchObject({
      owner: 'id-owner',
      source: null,
      customData: {},
    })
  })
})
