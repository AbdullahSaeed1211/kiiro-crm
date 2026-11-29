import { asId, type Id } from '@ops/kernel'
import { describe, expect, it } from 'vitest'
import {
  answerDeliverableAsClient,
  createDeliverable,
  findClientFile,
  listApprovalComments,
  postApprovalComment,
  postClientComment,
  type ApprovalCommentDeps,
} from '../src'
import { memoryApproval, OTHER, patchContent, patchDeliverable, PHOTO, who } from './memory-client-approval'
import { actor, depsFor, project } from './memory-work'

const onDeliverable = (body: unknown, subjectId = 'd1') => ({ subject: 'deliverable' as const, subjectId, body })

describe('a client commenting through their portal link', () => {
  it('saves a trimmed comment from the contact, records activity and tells the project owner', async () => {
    const memory = memoryApproval()
    expect((await postClientComment(memory.deps, who(), onDeliverable('  Looks great\n\nSecond line  '))).ok).toBe(true)
    expect(memory.comments).toMatchObject([
      { side: 'client', authorName: 'Pat Client', body: 'Looks great\n\nSecond line' },
    ])
    expect(memory.activity[0]).toMatchObject({ field: 'approval.comment', via: 'client_portal', deliverableId: 'd1' })
    expect(memory.commentEvents[0]?.recipientIds).toContain('manager')
  })

  it('keeps markup as the text it is, for the page to show as text', async () => {
    const memory = memoryApproval()
    await postClientComment(memory.deps, who(), onDeliverable('<img src=x onerror=alert(1)> & <b>bold</b>'))
    expect(memory.comments[0]?.body).toBe('<img src=x onerror=alert(1)> & <b>bold</b>')
  })

  it('refuses an empty comment and one over 2,000 characters', async () => {
    const memory = memoryApproval()
    const empty = await postClientComment(memory.deps, who(), onDeliverable('   '))
    const long = await postClientComment(memory.deps, who(), onDeliverable('x'.repeat(2001)))
    expect(empty).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(long).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(memory.comments).toHaveLength(0)
  })

  it('answers 429 with how long to wait and saves nothing when the link posts too often', async () => {
    const memory = memoryApproval({ allowed: false })
    const result = await postClientComment(memory.deps, who(), onDeliverable('Hello'))
    expect(result).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED', details: { retryAfterSeconds: 42 } } })
    expect(memory.comments).toHaveLength(0)
  })

  it('gives one neutral answer for another company, an unknown id and a draft', async () => {
    const memory = memoryApproval()
    const other = await postClientComment(memory.deps, who(OTHER), onDeliverable('Hi'))
    const unknown = await postClientComment(memory.deps, who(), onDeliverable('Hi', 'nope'))
    patchDeliverable(memory, { status: 'draft' })
    const draft = await postClientComment(memory.deps, who(), onDeliverable('Hi'))
    expect(new Set([other, unknown, draft].map((result) => JSON.stringify(result))).size).toBe(1)
    expect(other).toMatchObject({ ok: false, error: { code: 'NOT_FOUND', message: 'Deliverable not found' } })
    expect(memory.comments).toHaveLength(0)
  })
})

describe('a client commenting on content, and the request-changes note', () => {
  it('comments on content only once it was sent for approval', async () => {
    const memory = memoryApproval()
    const sent = await postClientComment(memory.deps, who(), { subject: 'content', subjectId: 'c1', body: 'Nice' })
    expect(sent.ok).toBe(true)
    patchContent(memory, { approvalSentAt: null, status: 'draft' })
    const draft = await postClientComment(memory.deps, who(), { subject: 'content', subjectId: 'c1', body: 'Nice' })
    expect(draft).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
  })

  it('keeps the note as the first comment, without a second activity entry', async () => {
    const memory = memoryApproval()
    await answerDeliverableAsClient(memory.deps, who(), {
      deliverableId: 'd1',
      version: 7,
      decision: 'request_changes',
      note: 'Bigger logo',
    })
    expect(memory.comments).toMatchObject([{ side: 'client', body: 'Bigger logo' }])
    expect(memory.activity).toHaveLength(1)
  })
})

function staffDeps(overrides: Partial<ApprovalCommentDeps> = {}) {
  const memory = memoryApproval()
  const deliverable = memory.deliverables.get(asId('d1'))
  const base = depsFor({ actor: actor('manager', 'manager') })
  const repo = {
    ...base.repo,
    getProject: () => Promise.resolve(project()),
    getDeliverable: (id: Id) => Promise.resolve(id === deliverable?.id ? deliverable : undefined),
  }
  const deps: ApprovalCommentDeps = {
    ...base,
    repo,
    comments: memory.deps.comments,
    actorName: 'Sam Staff',
    ...overrides,
  }
  return { memory, deps }
}

describe('staff commenting on a deliverable', () => {
  it('saves the comment as staff with activity and tells nobody', async () => {
    const { memory, deps } = staffDeps()
    const result = await postApprovalComment(deps, onDeliverable(' Updated the logo '))
    expect(result.ok).toBe(true)
    expect(memory.comments).toMatchObject([{ side: 'staff', authorName: 'Sam Staff', body: 'Updated the logo' }])
    expect(memory.activity[0]).toMatchObject({ via: 'staff' })
    expect(memory.commentEvents).toHaveLength(0)
    const listed = await listApprovalComments(deps, { subject: 'deliverable', subjectId: 'd1' })
    expect(listed).toMatchObject({ ok: true, value: [{ body: 'Updated the logo' }] })
  })

  it('answers not found for an unknown id and for a member who may not update the project', async () => {
    const unknown = await postApprovalComment(staffDeps().deps, onDeliverable('Hi', 'nope'))
    expect(unknown).toMatchObject({ error: { code: 'NOT_FOUND' } })
    const { memory, deps } = staffDeps({ can: () => false })
    expect(await postApprovalComment(deps, onDeliverable('Hi'))).toMatchObject({ error: { code: 'NOT_FOUND' } })
    expect(memory.comments).toHaveLength(0)
  })

  it('refuses an empty comment', async () => {
    const result = await postApprovalComment(staffDeps().deps, onDeliverable('  '))
    expect(result).toMatchObject({ error: { code: 'VALIDATION' } })
  })
})

describe('a file on a deliverable', () => {
  it('opens for its own company and for no other', async () => {
    const memory = memoryApproval()
    patchDeliverable(memory, { attachmentId: PHOTO.id })
    expect(await findClientFile(memory.deps, asId('acme'), 'a1')).toMatchObject({
      ok: true,
      value: { name: 'logo.png' },
    })
    expect(await findClientFile(memory.deps, OTHER, 'a1')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(await findClientFile(memory.deps, asId('acme'), 'unknown')).toMatchObject({ ok: false })
  })

  it('stays closed while the deliverable is still a draft', async () => {
    const memory = memoryApproval()
    patchDeliverable(memory, { attachmentId: PHOTO.id, status: 'draft' })
    expect(await findClientFile(memory.deps, asId('acme'), 'a1')).toMatchObject({ ok: false })
  })
})

describe('creating a deliverable with a description', () => {
  it('stores it trimmed, and nothing for a blank one', async () => {
    const created: unknown[] = []
    const base = depsFor()
    const deps = depsFor({
      repo: {
        ...base.repo,
        createDeliverable: (input) => {
          created.push(input)
          return Promise.resolve({ ...input, id: asId('new'), createdAt: 1, updatedAt: 1 })
        },
      },
    })
    await createDeliverable(deps, { projectId: 'project', title: 'Logo', description: '  Two options  ' })
    await createDeliverable(deps, { projectId: 'project', title: 'Logo', description: '   ' })
    expect(created).toMatchObject([{ description: 'Two options' }, { description: null }])
  })
})
