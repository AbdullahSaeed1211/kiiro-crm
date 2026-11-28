import type { Id } from '@ops/kernel'
import type { Workflow } from '@ops/platform'
import type { LapsedLease, LeaseSweepStore } from '../ports/queue'
import { releaseWrite } from './task-queue'

// One page under the paged-find chunk size, so one statement per run.
const BATCH = 50

async function sweepOne(
  store: LeaseSweepStore,
  input: { readonly lease: LapsedLease; readonly workflow: Workflow | undefined; readonly now: number },
): Promise<boolean> {
  const { lease, workflow, now } = input
  const stage = workflow?.stages.find((item) => item.id === lease.stageId)
  if (stage === undefined) return false
  const write = releaseWrite(
    { ...lease, stageCategory: stage.category },
    {
      workflow,
      actorId: null,
      now,
      activity: {
        verb: 'task.lease_expired',
        data: { holderId: lease.primaryAssigneeId, leaseExpiresAt: lease.leaseExpiresAt },
        // A second sweep of the same lapse cannot add a second entry.
        sourceKey: `task.lease_expired:${lease.id}:${String(lease.leaseExpiresAt)}`,
      },
    },
  )
  return (await store.saveTaskClaim(write)) !== undefined
}

/** Clears claims whose lease ran out; a task changed meanwhile is left for the next run. */
export async function sweepLapsedLeases(
  store: LeaseSweepStore,
  now: number,
): Promise<{ readonly processed: number; readonly released: number }> {
  const lapsed = await store.listLapsedLeases(now, BATCH)
  const workflows = new Map<Id, Workflow | undefined>()
  let released = 0
  for (const lease of lapsed) {
    if (!workflows.has(lease.workflowId)) workflows.set(lease.workflowId, await store.loadWorkflow(lease.workflowId))
    if (await sweepOne(store, { lease, workflow: workflows.get(lease.workflowId), now })) released += 1
  }
  return { processed: lapsed.length, released }
}
