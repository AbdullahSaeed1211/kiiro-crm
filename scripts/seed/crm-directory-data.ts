import type { ContactSeed, OrganizationSeed } from './crm-types'

export const ORGANIZATIONS: readonly OrganizationSeed[] = [
  ...(
    [
      ['lakeside-optics', 'Lakeside Optics', 'https://lakeside-optics.example.test', '+1 555-0100', ''],
      ['acme-cpa', 'Acme CPA', 'https://acme-cpa.example.test', '+1 555-0100', 'file@acme-cpa.example.test'],
      ['summit-law-office', 'Summit Law Office', 'https://summit-law.example.test', '+1 555-0100', ''],
      ['summit-legal', 'Summit Legal', 'https://summit-legal.example.test', '+1 555-0100', ''],
      ['acme-gold', 'Acme Gold', 'https://acme-gold.example.test', '+1 555-0100', 'customerservice@acme-gold.example.test'],
      ['fast-lane', 'Fast Lane', 'https://fast-lane.example.test', '+1 555-0100', 'info@fast-lane.example.test'],
      [
        'hhj',
        'Harbor Homes',
        'https://harbor-homes.example.test',
        '+1 555-0100',
        '',
        'Harbor Homes',
      ],
      ['green-leaf', 'Green Leaf', 'https://green-leaf.example.test', '', 'contact@green-leaf.example.test'],
      ['acme-media', 'Acme Media', 'https://example.com', '+1 555-0100', ''],
      ['bright-squad', 'Bright Squad', 'https://bright-squad.example.test', '', ''],
    ] as const
  ).map(([key, name, website, phone, email, previousName]) => ({
    key,
    name,
    website,
    phone,
    email,
    ...(previousName === undefined ? {} : { previousName }),
  })),
]

export const CONTACTS: readonly ContactSeed[] = []
