import { createJsonLogger } from '@ops/kernel'
import { guidesForTask } from '@ops/module-work'
import { createGuideRepository } from '@ops/adapter-payload'
import { recentComments } from '../collaboration/reads'
import type { RequestContext } from '../container'

const logger = createJsonLogger()
const NOTES = 5

interface ClaimFacts {
  readonly id: string
  readonly title: string
  readonly description: string | null
  readonly projectId: string | null
  readonly groupId: string | null
}

// Each part reports ok or error so an agent can tell "none" from "failed"; a failure never undoes the claim.
async function part<T>(name: string, taskId: string, read: () => Promise<readonly T[]>) {
  try {
    return { status: 'ok' as const, items: await read() }
  } catch (error) {
    logger.warn('task.claim_context_failed', {
      part: name,
      taskId,
      message: error instanceof Error ? error.message : 'error',
    })
    return { status: 'error' as const, items: [] }
  }
}

/** The matching guides and latest notes for a task the caller just claimed, read in parallel. */
export async function claimContext(context: RequestContext, task: ClaimFacts) {
  const facts = {
    title: task.title,
    description: task.description ?? '',
    projectId: task.projectId,
    groupId: task.groupId,
  }
  const [guides, notes] = await Promise.all([
    part('guides', task.id, () => guidesForTask({ repo: createGuideRepository(context.req) }, facts)),
    part('notes', task.id, async () =>
      (await recentComments(context, { recordType: 'task', recordId: task.id }, NOTES)).map(
        ({ id, authorName, body, createdAt }) => ({ id, authorName, body, createdAt }),
      ),
    ),
  ])
  return { guides, notes }
}
