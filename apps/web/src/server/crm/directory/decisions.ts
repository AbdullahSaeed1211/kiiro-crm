import type { RequestContext } from '../../container'
import { loadPeople } from '../../people'
import type { EmailThreadMessage } from './types'

/** Fills in the name of whoever decided each held send, as far as the viewer may read people. */
export async function withDecisionNames<T extends EmailThreadMessage>(
  context: RequestContext,
  messages: readonly T[],
): Promise<readonly T[]> {
  const ids = messages.flatMap((message) => (message.decision?.byId ? [message.decision.byId] : []))
  if (ids.length === 0) return messages
  const people = await loadPeople(context, ids)
  return messages.map((message) => {
    const { decision } = message
    if (decision === null) return message
    return { ...message, decision: { ...decision, byName: people.get(decision.byId ?? '')?.name ?? null } }
  })
}
