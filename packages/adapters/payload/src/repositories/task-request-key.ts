import type { TaskDraft } from '@ops/module-work'
import type { PayloadRequest } from 'payload'
import { COLLECTIONS } from '../contracts/names'
import type { Doc } from './documents'
import { createAsSystem } from './local-api'
import { taskData } from './task-write-data'

/** The task created with `requestKey`, archived or not, read without access filters. */
export async function findTaskDocByKey(req: PayloadRequest, requestKey: string): Promise<Doc | undefined> {
  const found = await req.payload.find({
    collection: COLLECTIONS.tasks,
    where: { requestKey: { equals: requestKey } },
    limit: 1,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    trash: true,
    req,
  })
  return found.docs[0]
}

/** Creates the task; `undefined` when a concurrent create with the same request key won the unique index. */
export async function createOrLoseRace(req: PayloadRequest, draft: TaskDraft): Promise<Doc | undefined> {
  try {
    return await createAsSystem(req, COLLECTIONS.tasks, taskData(draft))
  } catch (error) {
    if (draft.requestKey !== undefined && (await findTaskDocByKey(req, draft.requestKey)) !== undefined)
      return undefined
    throw error
  }
}
