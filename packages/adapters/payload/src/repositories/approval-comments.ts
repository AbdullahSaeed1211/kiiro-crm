import type { Id } from '@ops/kernel'
import type { ApprovalComment, ApprovalCommentStore, ApprovalSubject } from '@ops/module-work'
import type { PayloadRequest } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import { createUnitOfWork } from '../uow/unit-of-work'
import { fieldOf, idOf, msOf, numberOf, oneOf, textOf, type Doc } from './documents'
import { createAsSystem } from './local-api'

const PAGE = 500

const SUBJECTS = ['deliverable', 'content'] as const
const SIDES = ['client', 'staff'] as const

interface CommentKeys {
  readonly id: Id
  readonly projectId: Id
  readonly subject: ApprovalSubject
  readonly side: ApprovalComment['side']
  readonly subjectId: Id
}

/** The fields a comment cannot work without, or undefined when a stored row lacks one. */
function keysOf(doc: Doc): CommentKeys | undefined {
  const keys = {
    id: idOf(fieldOf(doc, 'id')),
    projectId: idOf(fieldOf(doc, 'project')),
    subject: oneOf(SUBJECTS, textOf(doc, 'subjectType')),
    side: oneOf(SIDES, textOf(doc, 'side')),
    subjectId: idOf(textOf(doc, 'subjectId')),
  }
  return Object.values(keys).includes(undefined) ? undefined : (keys as CommentKeys)
}

function mapComment(doc: Doc): ApprovalComment | undefined {
  const keys = keysOf(doc)
  if (keys === undefined) return undefined
  return {
    ...keys,
    authorName: textOf(doc, 'authorName') ?? '',
    body: textOf(doc, 'body') ?? '',
    createdAt: numberOf(doc, 'occurredAt') ?? msOf(fieldOf(doc, 'createdAt')) ?? 0,
  }
}

async function list(req: PayloadRequest, subject: ApprovalSubject, subjectIds: readonly Id[]) {
  if (subjectIds.length === 0) return []
  const page = await req.payload.find({
    collection: COLLECTIONS.approvalComments,
    where: { and: [{ subjectType: { equals: subject } }, { subjectId: { in: [...subjectIds] } }] },
    sort: 'occurredAt',
    limit: PAGE,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return page.docs.flatMap((doc) => mapComment(doc) ?? [])
}

async function add(req: PayloadRequest, input: Parameters<ApprovalCommentStore['add']>[0]): Promise<ApprovalComment> {
  const { comment, activity } = input
  return createUnitOfWork(req).run(async () => {
    const doc = await createAsSystem(req, COLLECTIONS.approvalComments, {
      project: comment.projectId,
      subjectType: comment.subject,
      subjectId: comment.subjectId,
      side: comment.side,
      authorUser: comment.authorUserId,
      authorContact: comment.authorContactId,
      authorName: comment.authorName,
      body: comment.body,
      occurredAt: comment.createdAt,
    })
    if (activity !== null)
      await createAsSystem(req, COLLECTIONS.activity, {
        recordType: 'project',
        recordId: comment.projectId,
        verb: 'field.changed',
        actor: comment.authorUserId,
        data: { ...activity, commentId: idOf(fieldOf(doc, 'id')) },
        occurredAt: comment.createdAt,
      })
    const saved = mapComment(doc)
    if (saved === undefined) throw new Error('Created comment is incomplete')
    return saved
  })
}

/** Comment threads for deliverables and content items. Reads and writes run as the system; callers check access first. */
export function createApprovalCommentStore(req: PayloadRequest): ApprovalCommentStore {
  return { list: (subject, ids) => list(req, subject, ids), add: (input) => add(req, input) }
}
