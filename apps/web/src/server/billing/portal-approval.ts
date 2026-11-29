import { createApprovalCommentStore, createClientApprovalStore, createNotificationStore } from '@ops/adapter-payload'
import { asId, systemClock, type Id, type Result } from '@ops/kernel'
import { PORTAL_INVALID, resolvePortalLink, type PortalLink, type PortalPublicDeps } from '@ops/module-billing'
import {
  answerContentAsClient,
  answerDeliverableAsClient,
  approveContentBatchAsClient,
  listClientContent,
  listClientDeliverables,
  type ClientAnswerEvent,
  type ClientCommentEvent,
  type ClientAnswerer,
  type ClientApprovalDeps,
  type ClientContentItem,
  type ClientDeliverable,
} from '@ops/module-work'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { z } from 'zod'
import { APPROVAL_MESSAGE_COPY } from '../../i18n/client-approval-copy'
import { catalogFor, fill } from '../../i18n/locale'
import { actionError, toActionResult, type ActionResult } from '../action-result'
import { payloadForAuth } from '../auth/api'
import { loadPortalWorkspace } from './portal-page'
import { portalPublicDeps } from './portal-deps'
import { postCommentWith, portalFileWith } from './portal-comment-core'
import { allowDeliverableAnswer } from './portal-rate-limit'

const answerInput = z.object({ token: z.string(), kind: z.enum(['deliverable', 'content', 'content_batch']) }).loose()

/** The people to tell: the responsible ones the module names, plus every active owner. */
async function recipients(payload: Payload, req: PayloadRequest, responsible: readonly Id[]): Promise<Id[]> {
  const owners = await payload.find({
    collection: 'users',
    where: { and: [{ role: { equals: 'owner' } }, { active: { equals: true } }] },
    select: { name: true },
    limit: 50,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return [...new Set([...responsible, ...owners.docs.map((doc) => asId(doc.id))])]
}

function noticeFor(event: ClientAnswerEvent, copy: (typeof APPROVAL_MESSAGE_COPY)['en']): string {
  const values = { title: event.title, project: event.project.name, count: event.count }
  if (event.count > 1) return fill(copy.approvedBatchNotice, values)
  return fill(event.decision === 'approve' ? copy.approvedNotice : copy.changesNotice, values)
}

async function notifyAnswer(payload: Payload, req: PayloadRequest, event: ClientAnswerEvent): Promise<void> {
  const { locale } = await loadPortalWorkspace()
  const message = noticeFor(event, catalogFor(APPROVAL_MESSAGE_COPY, locale))
  const store = createNotificationStore(payload)
  for (const userId of await recipients(payload, req, event.recipientIds))
    await store.insertIfAbsent({
      userId,
      type: 'client_response',
      dedupeKey: `${event.kind}:${event.subjectId}:client_response:${String(event.version)}:${userId}`,
      record: { type: 'project', id: event.project.id },
      data: { message, subjectId: event.subjectId, kind: event.kind, decision: event.decision },
    })
}

async function notifyComment(payload: Payload, req: PayloadRequest, event: ClientCommentEvent): Promise<void> {
  const { locale } = await loadPortalWorkspace()
  const message = fill(catalogFor(APPROVAL_MESSAGE_COPY, locale).commentNotice, {
    title: event.title,
    project: event.project.name,
  })
  const store = createNotificationStore(payload)
  for (const userId of await recipients(payload, req, event.recipientIds))
    await store.insertIfAbsent({
      userId,
      type: 'client_response',
      dedupeKey: `${event.subject}:${event.subjectId}:client_comment:${event.commentId}:${userId}`,
      record: { type: 'project', id: event.project.id },
      data: { message, subjectId: event.subjectId, kind: event.subject, comment: true },
    })
}

/** The client's side of approval: only a token, no session. */
async function portalApprovalDeps(): Promise<ClientApprovalDeps & { readonly req: PayloadRequest }> {
  const payload = await payloadForAuth()
  const req = await createLocalReq({ context: { authOperation: 'portal' } }, payload)
  return {
    req,
    store: createClientApprovalStore(req),
    comments: createApprovalCommentStore(req),
    clock: systemClock,
    allow: allowDeliverableAnswer,
    notify: (event) => notifyAnswer(payload, req, event),
    notifyComment: (event) => notifyComment(payload, req, event),
  }
}

/** What a link's company may read and answer. The caller has already checked the link. */
export async function loadPortalApprovals(
  organizationId: string,
): Promise<{ readonly deliverables: readonly ClientDeliverable[]; readonly content: readonly ClientContentItem[] }> {
  const deps = await portalApprovalDeps()
  const [deliverables, content] = await Promise.all([
    listClientDeliverables(deps, asId(organizationId)),
    listClientContent(deps, asId(organizationId)),
  ])
  return { deliverables, content }
}

async function contactName(deps: { readonly req: PayloadRequest }, contactId: Id): Promise<string> {
  const found = await deps.req.payload.find({
    collection: 'contacts',
    where: { id: { equals: contactId } },
    select: { firstName: true, lastName: true },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req: deps.req,
  })
  const doc = found.docs.at(0)
  return doc === undefined ? '' : [doc.firstName, doc.lastName].filter(Boolean).join(' ')
}

type Run = (deps: ClientApprovalDeps, who: ClientAnswerer, answer: unknown) => Promise<Result<unknown>>

const RUN: Readonly<Record<'deliverable' | 'content' | 'content_batch', { run: Run; verb: string }>> = {
  deliverable: { run: answerDeliverableAsClient, verb: 'deliverable.answered' },
  content: { run: answerContentAsClient, verb: 'content.answered' },
  content_batch: { run: approveContentBatchAsClient, verb: 'content.batch_approved' },
}

interface Authorized {
  readonly kind: keyof typeof RUN
  readonly link: PortalLink
  readonly answer: Readonly<Record<string, unknown>>
}

/** The link a token opens and the answer it carries, or `undefined` for a wrong, expired or revoked token. */
async function authorize(publicDeps: PortalPublicDeps, input: unknown): Promise<Authorized | undefined> {
  const parsed = answerInput.safeParse(input)
  if (!parsed.success) return undefined
  const link = await resolvePortalLink(publicDeps, parsed.data.token)
  const answer = Object.fromEntries(Object.entries(parsed.data).filter(([key]) => key !== 'token' && key !== 'kind'))
  return link === undefined ? undefined : { kind: parsed.data.kind, link, answer }
}

/** Validation and rate-limit refusals are the client's typing or clicking; the others show a stale or repeated answer. */
const worthAuditing = (result: Result<unknown>): boolean =>
  result.ok || result.error.code === 'CONFLICT' || result.error.code === 'NOT_FOUND'

/** Answers for the contact a token belongs to; a wrong, expired or revoked token gets the quote flow's reply. */
export async function answerAsClient(input: unknown): Promise<ActionResult> {
  const publicDeps = await portalPublicDeps()
  const authorized = await authorize(publicDeps, input)
  if (authorized === undefined) return actionError('NOT_FOUND', PORTAL_INVALID)
  const { link, kind, answer } = authorized
  const deps = await portalApprovalDeps()
  const who = {
    linkId: link.id,
    organizationId: link.organizationId,
    contactId: link.contactId,
    name: await contactName(deps, link.contactId),
  }
  const { run, verb } = RUN[kind]
  const result = await run(deps, who, answer)
  if (worthAuditing(result))
    await publicDeps.audit({
      verb: result.ok ? verb : `${kind}.answer_refused`,
      summary: result.ok ? link.email : `${result.error.message} (${link.email})`,
      data: { organizationId: link.organizationId, portalLinkId: link.id, kind },
    })
  return toActionResult(result.ok ? { ok: true, value: undefined } : result)
}

/** A client's comment through their link; the token is the only credential. */
export async function commentAsClient(input: unknown): Promise<ActionResult> {
  const [publicDeps, approval] = await Promise.all([portalPublicDeps(), portalApprovalDeps()])
  return postCommentWith({ publicDeps, approval, contactName: (id) => contactName(approval, id) }, input)
}

/** The file a token may open, or `undefined` for a wrong, expired or revoked token and for any file it may not see. */
export async function portalFileFor(request: { token: string; attachmentId: string }) {
  const [publicDeps, approval] = await Promise.all([portalPublicDeps(), portalApprovalDeps()])
  return portalFileWith({ publicDeps, approval }, request)
}
