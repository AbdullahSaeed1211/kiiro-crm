import type { Id } from '@ops/kernel'
import { isManagerUp } from '@ops/platform'
import type { CollectionSlug, PayloadRequest } from 'payload'
import { resolveActor } from '../access/actor'
import { COLLECTIONS } from '../contracts/names'
import { canReadParentReference } from '../collections/collaboration/fields'
import { createNotificationStore } from '../repositories/notification-store'
import { fanOutMentions, parseMentions } from './mentions'

export interface CreateCommentInput {
  readonly recordType: string
  readonly recordId: string
  readonly body: string
}

export function validateCommentBody(body: string): string | undefined {
  if (body.trim() === '') return 'Comment body is required.'
  if (body.length > 10_000) return 'Comment body must be 10,000 characters or fewer.'
  return undefined
}

function recordValue(doc: object, key: string): unknown {
  return (doc as Record<string, unknown>)[key]
}

/** Soft-deletes a comment without exposing a hard-delete path to callers. */
export async function softDeleteComment(req: PayloadRequest, commentId: string) {
  const actor = await resolveActor(req)
  if (actor?.active !== true) throw new Error('An active user is required.')
  const comment = await req.payload.findByID({
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- leaf collection is not in generated types yet
    collection: 'comments' as unknown as CollectionSlug,
    id: commentId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const author = recordValue(comment, 'author')
  const authorId = typeof author === 'object' && author !== null ? recordValue(author, 'id') : author
  const reference = {
    recordType: String(recordValue(comment, 'recordType')),
    recordId: String(recordValue(comment, 'recordId')),
  }
  if (!(await canReadParentReference(req, reference)) || (!isManagerUp(actor) && String(authorId) !== String(actor.id)))
    throw new Error('The comment is not available.')
  const update = req.payload.update.bind(req.payload) as unknown as (args: Record<string, unknown>) => Promise<unknown>
  return update({
    collection: 'comments',
    id: commentId,
    data: { body: '[deleted]', mentions: [], deletedAt: Date.now(), editedAt: Date.now() },
    depth: 0,
    overrideAccess: true,
    req,
  })
}

async function fanOutCreatedComment({
  req,
  input,
  comment,
  actorId,
  mentions,
}: {
  req: PayloadRequest
  input: CreateCommentInput
  comment: object
  actorId: Id
  mentions: readonly Id[]
}) {
  const commentId = String(Reflect.get(comment, 'id')) as Id
  return fanOutMentions(
    { commentId, recordType: input.recordType, recordId: input.recordId as Id, authorId: actorId, mentions, actorId },
    {
      notifications: createNotificationStore(req.payload),
      isActiveUser: async (id) => {
        try {
          const user = await req.payload.findByID({
            collection: COLLECTIONS.users,
            id,
            depth: 0,
            overrideAccess: true,
            req,
          })
          return Reflect.get(user, 'active') === true
        } catch {
          return false
        }
      },
    },
  )
}

/** Notifies the users a comment written outside Payload mentions; returns who was notified. */
export function notifyCommentMentions(
  req: PayloadRequest,
  comment: {
    readonly id: Id
    readonly recordType: string
    readonly recordId: string
    readonly body: string
    readonly authorId: Id
  },
): Promise<readonly Id[]> {
  const mentions = parseMentions(comment.body)
  if (mentions.length === 0) return Promise.resolve([])
  const input = { recordType: comment.recordType, recordId: comment.recordId, body: comment.body }
  return fanOutCreatedComment({ req, input, comment: { id: comment.id }, actorId: comment.authorId, mentions })
}

/** The single comment write boundary: active actor, parent scope, body, mentions and notification fan-out. */
export async function createComment(req: PayloadRequest, input: CreateCommentInput) {
  const actor = await resolveActor(req)
  if (actor?.active !== true) throw new Error('An active user is required.')
  const bodyError = validateCommentBody(input.body)
  if (bodyError !== undefined) throw new Error(bodyError)
  if (!(await canReadParentReference(req, { recordType: input.recordType, recordId: input.recordId })))
    throw new Error('The referenced record is not available.')

  const mentions = parseMentions(input.body)
  const create = req.payload.create as unknown as (args: Record<string, unknown>) => Promise<object>
  const comment = await create({
    collection: 'comments',
    data: {
      recordType: input.recordType,
      recordId: input.recordId,
      author: actor.id,
      body: input.body,
      mentions,
    },
    depth: 0,
    // The parent was checked above with the same rule the collection's create access runs; hooks still validate.
    overrideAccess: true,
    user: req.user,
    req,
  })
  const mentionedUserIds = await fanOutCreatedComment({ req, input, comment, actorId: actor.id, mentions })
  return { comment, mentionedUserIds }
}
