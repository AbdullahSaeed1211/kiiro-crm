import { asId, type Id } from '@ops/kernel'
import { PORTAL_INVALID, type PortalLink } from '@ops/module-billing'
import type { ApprovalComment, ClientApprovalDeps, ClientFile } from '@ops/module-work'
import { describe, expect, it } from 'vitest'
import { portalFileWith, postCommentWith, type PortalEnv } from '../../src/server/billing/portal-comment-core'
import { fileSizeLabel, webLinkOf } from '../../src/server/billing/portal-format'

const TOKEN = 'a'.repeat(64)
const NOW = 1_000
const ACME = asId('acme')
const FILE: ClientFile = { id: asId('a1'), name: 'logo.png', mime: 'image/png', sizeBytes: 5, storageKey: 'k' }

const link = (extra: Partial<PortalLink> = {}): PortalLink => ({
  id: asId('link'),
  organizationId: ACME,
  contactId: asId('contact'),
  email: 'pat@client.example.test',
  scope: 'approvals',
  tokenHash: TOKEN,
  expiresAt: NOW + 1_000,
  revokedAt: null,
  lastOpenedAt: null,
  createdById: asId('staff'),
  createdAt: 0,
  ...extra,
})

const project = { id: asId('p1'), name: 'Site', ownerId: asId('manager'), memberIds: [] }
const deliverable = {
  id: asId('d1'),
  projectId: project.id,
  title: 'Logo',
  ownerId: asId('staff'),
  status: 'sent_to_client',
}

function approvalDeps(comments: ApprovalComment[], limit: number): ClientApprovalDeps {
  let attempts = 0
  return {
    store: {
      find: (organizationId: Id) => Promise.resolve(organizationId === ACME ? { deliverable, project } : undefined),
      findFile: (organizationId: Id) => Promise.resolve(organizationId === ACME ? FILE : undefined),
    },
    comments: {
      add: ({ comment }: { comment: Omit<ApprovalComment, 'id'> }) => {
        const saved = { ...comment, id: asId(`c${String(comments.length)}`) } as ApprovalComment
        comments.push(saved)
        return Promise.resolve(saved)
      },
    },
    clock: { now: () => NOW },
    allow: () => ({ allowed: (attempts += 1) <= limit, retryAfterSeconds: 30 }),
  } as unknown as ClientApprovalDeps
}

function env(found: PortalLink | undefined, limit = 6) {
  const comments: ApprovalComment[] = []
  const audits: string[] = []
  const value: PortalEnv = {
    publicDeps: {
      links: { findByTokenHash: () => Promise.resolve(found) },
      tokens: { hash: (secret: string) => Promise.resolve(secret) },
      clock: { now: () => NOW },
      audit: (event: { verb: string }) => {
        audits.push(event.verb)
        return Promise.resolve()
      },
    } as unknown as PortalEnv['publicDeps'],
    approval: approvalDeps(comments, limit),
    contactName: () => Promise.resolve('Pat Client'),
  }
  return { value, comments, audits }
}

const post = { token: TOKEN, kind: 'deliverable', itemId: 'd1', body: 'Hello' }

describe('a portal link posting a comment', () => {
  it('saves it for a working link', async () => {
    const { value, comments, audits } = env(link())
    expect(await postCommentWith(value, post)).toMatchObject({ ok: true })
    expect(comments).toHaveLength(1)
    expect(audits).toEqual(['deliverable.commented'])
  })

  it.each([
    ['revoked', link({ revokedAt: 5 })],
    ['expired', link({ expiresAt: NOW - 1 })],
    ['unknown', undefined],
  ])('gets the neutral reply and saves nothing for a %s link', async (_name, found) => {
    const { value, comments } = env(found)
    expect(await postCommentWith(value, post)).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: PORTAL_INVALID },
    })
    expect(comments).toHaveLength(0)
  })

  it('refuses a malformed token the same way', async () => {
    const { value } = env(link())
    expect(await postCommentWith(value, { ...post, token: 'short' })).toMatchObject({
      error: { message: PORTAL_INVALID },
    })
  })

  it('is rate limited, with the wait time', async () => {
    const { value, comments } = env(link(), 2)
    await postCommentWith(value, post)
    await postCommentWith(value, post)
    expect(await postCommentWith(value, post)).toMatchObject({
      ok: false,
      error: { code: 'RATE_LIMITED', retryAfterSeconds: 30 },
    })
    expect(comments).toHaveLength(2)
  })
})

describe('a portal link opening a file', () => {
  const request = { token: TOKEN, attachmentId: 'a1' }

  it('opens a file the company can see', async () => {
    expect(await portalFileWith(env(link()).value, request)).toMatchObject({ name: 'logo.png' })
  })

  it.each([
    ['revoked', link({ revokedAt: 5 })],
    ['expired', link({ expiresAt: NOW - 1 })],
    ['unknown', undefined],
  ])('reads nothing for a %s link', async (_name, found) => {
    expect(await portalFileWith(env(found).value, request)).toBeUndefined()
  })

  it('reads nothing for another company', async () => {
    expect(await portalFileWith(env(link({ organizationId: asId('other') })).value, request)).toBeUndefined()
  })
})

describe('what the portal shows as a link or size', () => {
  it('links only web addresses', () => {
    expect(webLinkOf('https://example.test/a')).toBe('https://example.test/a')
    expect(webLinkOf('http://example.test')).toBe('http://example.test/')
    expect(webLinkOf('javascript:alert(1)')).toBeUndefined()
    expect(webLinkOf('data:text/html,<b>x</b>')).toBeUndefined()
    expect(webLinkOf('not a url')).toBeUndefined()
    expect(webLinkOf(null)).toBeUndefined()
  })

  it('writes sizes for people', () => {
    expect([fileSizeLabel(12), fileSizeLabel(2048), fileSizeLabel(3 * 1024 * 1024)]).toEqual(['12 B', '2 KB', '3.0 MB'])
  })
})
