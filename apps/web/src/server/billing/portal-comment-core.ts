import type { Id } from '@ops/kernel'
import { PORTAL_INVALID, resolvePortalLink, type PortalLink, type PortalPublicDeps } from '@ops/module-billing'
import {
  findClientFile,
  postClientComment,
  type ClientApprovalDeps,
  type ClientAnswerer,
  type ClientFile,
} from '@ops/module-work'
import { z } from 'zod'
import { actionError, toActionResult, type ActionResult } from '../action-result'

const commentInput = z
  .object({
    token: z.string(),
    kind: z.enum(['deliverable', 'content']),
    itemId: z.string().min(1),
    body: z.string(),
  })
  .strict()

/** What the portal's token-gated actions need; the Payload-backed wiring and the tests each supply their own. */
export interface PortalEnv {
  readonly publicDeps: Pick<PortalPublicDeps, 'links' | 'tokens' | 'clock' | 'audit'>
  readonly approval: ClientApprovalDeps
  readonly contactName: (contactId: Id) => Promise<string>
}

const whoOf = async (env: PortalEnv, link: PortalLink): Promise<ClientAnswerer> => ({
  linkId: link.id,
  organizationId: link.organizationId,
  contactId: link.contactId,
  name: await env.contactName(link.contactId),
})

/** A client's comment on an item their company can see; a wrong, expired or revoked token gets the quote flow's reply. */
export async function postCommentWith(env: PortalEnv, input: unknown): Promise<ActionResult> {
  const parsed = commentInput.safeParse(input)
  const link = parsed.success ? await resolvePortalLink(env.publicDeps, parsed.data.token) : undefined
  if (!parsed.success || link === undefined) return actionError('NOT_FOUND', PORTAL_INVALID)
  const { kind, itemId, body } = parsed.data
  const result = await postClientComment(env.approval, await whoOf(env, link), {
    subject: kind,
    subjectId: itemId,
    body,
  })
  if (result.ok)
    await env.publicDeps.audit({
      verb: `${kind}.commented`,
      summary: link.email,
      data: { organizationId: link.organizationId, portalLinkId: link.id, kind },
    })
  return toActionResult(result.ok ? { ok: true, value: undefined } : result)
}

/** The file a link may open, or `undefined` for any reason it may not, so the caller can answer one neutral 404. */
export async function portalFileWith(
  env: Pick<PortalEnv, 'publicDeps' | 'approval'>,
  request: { readonly token: string; readonly attachmentId: string },
): Promise<ClientFile | undefined> {
  const link = await resolvePortalLink(env.publicDeps, request.token)
  if (link === undefined) return undefined
  const found = await findClientFile(env.approval, link.organizationId, request.attachmentId)
  return found.ok ? found.value : undefined
}
