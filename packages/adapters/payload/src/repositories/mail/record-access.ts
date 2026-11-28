import type { MailRecordRef, RecordAccessLevel } from '@ops/module-mail'
import { can, type AccessResource } from '@ops/platform'
import type { PayloadRequest } from 'payload'
import { resolveActor } from '../../access/actor'
import { fieldOf, idOf, idsOf, type Doc } from '../documents'
import { loose, mailableRecord } from './shared'

/** The ownership facts the update policy reads from a stored record. */
function resourceOf(type: string, doc: Doc): AccessResource {
  const optional = { ownerId: 'owner', createdById: 'createdBy', groupId: 'group', assignedById: 'assignedById' }
  const found = Object.entries(optional).flatMap(([key, field]) => {
    const id = idOf(fieldOf(doc, field))
    return id === undefined ? [] : [[key, id] as const]
  })
  return { type, ...Object.fromEntries(found), assigneeIds: idsOf(fieldOf(doc, 'assignees')) }
}

/** What the request's user may do with a mailable record: the collection's read scope, then the update policy. */
export function createRecordAccess(req: PayloadRequest): (record: MailRecordRef) => Promise<RecordAccessLevel> {
  return async (record) => {
    const collection = mailableRecord(record.type)?.collection
    const actor = await resolveActor(req)
    if (collection === undefined || actor?.active !== true) return 'none'
    const found = await loose(req.payload).find({
      collection,
      where: { id: { equals: record.id } },
      limit: 1,
      pagination: false,
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    const doc = found.docs[0]
    if (doc === undefined) return 'none'
    return can(actor, 'update', resourceOf(record.type, doc)) ? 'update' : 'read'
  }
}
