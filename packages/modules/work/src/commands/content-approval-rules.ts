import type { ContentItemRecord, ContentStatus } from '../ports/work'

interface Change {
  readonly status?: ContentStatus | undefined
  readonly title?: string | undefined
  readonly body?: string | null | undefined
  readonly channel?: string | null | undefined
}

const CLIENT_STATES: readonly ContentStatus[] = ['awaiting_approval', 'approved', 'changes_requested']
const LIVE_STATES: readonly ContentStatus[] = ['scheduled', 'published']
const COPY_FIELDS = ['title', 'body', 'channel'] as const

/** Why moving to a live state is refused for an item already in the approval flow, if it is. */
function liveRefusal(item: ContentItemRecord): string | undefined {
  if (item.status === 'awaiting_approval' || item.status === 'changes_requested')
    return 'Wait for the client to approve this before scheduling it.'
  if (item.status === 'draft' && item.approvalSentAt !== null)
    return 'This changed after it was sent for approval. Send it for approval again first.'
  return undefined
}

/** Staff cannot set the states that record the client's answer; items never sent for approval are unaffected. */
export function approvalRefusal(item: ContentItemRecord, change: Change): string | undefined {
  const next = change.status
  if (next === undefined || next === item.status) return undefined
  if (CLIENT_STATES.includes(next)) return 'Only the client can approve or ask for changes.'
  return LIVE_STATES.includes(next) ? liveRefusal(item) : undefined
}

/** Whether an edit changes what the client approved: its title, caption or channel, on approved work not yet published. */
export function editsApprovedCopy(item: ContentItemRecord, change: Change): boolean {
  const approved = item.approvalSentAt !== null && (item.status === 'approved' || item.status === 'scheduled')
  return approved && COPY_FIELDS.some((field) => change[field] !== undefined && change[field] !== item[field])
}
