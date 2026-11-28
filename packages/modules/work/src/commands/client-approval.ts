import { asId, domainError, err, invalidInput, ok, type Id } from '@ops/kernel'
import type { ClientAnswerer, ClientApprovalDeps, ClientDeliverable } from '../ports/client-approval'
import type { DeliverableRecord, WorkDeps, WorkResult } from '../ports/work'
import { answerDeliverableSchema, sendForApprovalSchema } from '../schema'
import { isLegalDeliverableResponse } from './agency-work'
import { editableProject, notFound, nullableText } from './agency-work-support'
import {
  ALREADY_ANSWERED,
  answerActivity,
  DECISION_STATUS,
  notifySafely,
  OUT_OF_DATE,
  rateRefusal,
  responsibleIds,
} from './client-approval-support'

type Answer = ReturnType<typeof answerDeliverableSchema.parse>

/** What a client sees for their company: deliverables that were sent, with their answers. */
export function listClientDeliverables(
  deps: ClientApprovalDeps,
  organizationId: Id,
): Promise<readonly ClientDeliverable[]> {
  return deps.store.listForOrganization(organizationId)
}

function refusal(deliverable: DeliverableRecord, answer: Answer): WorkResult<never> | undefined {
  if (deliverable.status === 'draft') return notFound('Deliverable')
  if (!isLegalDeliverableResponse(deliverable.status, DECISION_STATUS[answer.decision]))
    return err(domainError('CONFLICT', ALREADY_ANSWERED))
  if (deliverable.updatedAt !== answer.version) return err(domainError('CONFLICT', OUT_OF_DATE))
  return undefined
}

/**
 * The client approves or asks for changes through their portal link. One answer per version: the write only lands
 * while the deliverable still has the version the client read, so a second click or an edited deliverable is refused.
 */
export async function answerDeliverableAsClient(
  deps: ClientApprovalDeps,
  who: ClientAnswerer,
  input: unknown,
): Promise<WorkResult<DeliverableRecord>> {
  const limited = rateRefusal(deps, who)
  if (limited !== undefined) return limited
  const parsed = answerDeliverableSchema.safeParse(input)
  if (!parsed.success)
    return err(invalidInput(parsed.error.issues[0]?.message ?? 'Your answer is invalid.', parsed.error.issues))
  const found = await deps.store.find(who.organizationId, asId(parsed.data.deliverableId))
  if (found === undefined) return notFound('Deliverable')
  const refused = refusal(found.deliverable, parsed.data)
  if (refused !== undefined) return refused
  const status = DECISION_STATUS[parsed.data.decision]
  const now = deps.clock.now()
  const note = nullableText(parsed.data.note)
  const saved = await deps.store.save({
    record: found.deliverable,
    patch: { status, respondedAt: now, respondedBy: null, respondedByContactId: who.contactId, responseNote: note },
    activity: answerActivity('deliverable', found.deliverable, { status, note, version: parsed.data.version, who }),
    occurredAt: now,
  })
  if (saved === undefined) return err(domainError('CONFLICT', ALREADY_ANSWERED))
  await notifySafely(deps, {
    kind: 'deliverable',
    subjectId: saved.id,
    title: saved.title,
    version: saved.updatedAt,
    count: 1,
    project: found.project,
    decision: parsed.data.decision,
    recipientIds: responsibleIds(found.project.ownerId, saved.ownerId),
  })
  return ok(saved)
}

/** What staff may send: the deliverable, once the actor may update its project, and only when it can move to sent. */
export async function prepareApprovalSend(deps: WorkDeps, input: unknown) {
  const parsed = sendForApprovalSchema.safeParse(input)
  if (!parsed.success) return err(invalidInput('Choose what to send.', parsed.error.issues))
  const deliverable = await deps.repo.getDeliverable(asId(parsed.data.deliverableId))
  if (deliverable === undefined) return notFound('Deliverable')
  const project = await editableProject(deps, deliverable.projectId)
  if (project === undefined) return notFound('Deliverable')
  if (!isLegalDeliverableResponse(deliverable.status, 'sent_to_client'))
    return err(
      domainError('CONFLICT', 'Only a draft or a deliverable with requested changes can be sent for approval.'),
    )
  return ok({ deliverable, project, request: parsed.data })
}
