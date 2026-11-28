import type { getCloudflareContext } from '@opennextjs/cloudflare'
import type { Payload } from 'payload'
import { z } from 'zod'
import type { AuthContext } from '../../../../collaboration/auth'
import { canReadParent } from '../../../../collaboration/parents'
import { badRequest, forbidden } from '../../../../collaboration/responses'
import { failure } from '../../../respond'

const MAX_TOTAL_ATTACHMENT_BYTES = 5 * 1024 * 1024 - 128 * 1024

interface AttachmentScope {
  readonly recordType: string
  readonly recordId: string
  readonly attachmentIds: readonly string[]
}

const attachmentSchema = z.object({
  id: z.string(),
  fileKey: z.string(),
  fileName: z.string(),
  mime: z.string(),
  sizeBytes: z.number(),
})

export type AuthorizedAttachment = z.infer<typeof attachmentSchema>

async function loadAttachments(
  payload: Payload,
  input: AttachmentScope,
  user: Record<string, unknown>,
): Promise<readonly AuthorizedAttachment[] | null> {
  if (input.attachmentIds.length === 0) return []
  const result = await payload.find({
    collection: 'attachments',
    where: {
      and: [
        { id: { in: [...input.attachmentIds] } },
        { recordType: { equals: input.recordType } },
        { recordId: { equals: input.recordId } },
      ],
    },
    limit: input.attachmentIds.length,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user,
  })
  const attachments = result.docs.flatMap((doc) => {
    const parsed = attachmentSchema.safeParse(doc)
    return parsed.success ? [parsed.data] : []
  })
  return attachments.length === input.attachmentIds.length ? attachments : null
}

function base64(bytes: ArrayBuffer): string {
  const data = new Uint8Array(bytes)
  let binary = ''
  for (let index = 0; index < data.length; index += 0x8000)
    binary += String.fromCharCode(...data.subarray(index, Math.min(index + 0x8000, data.length)))
  return btoa(binary)
}

export type Env = Awaited<ReturnType<typeof getCloudflareContext>>['env']

/** Reads each attachment from storage into a mail attachment, or a 409 when one is gone. */
export async function readAttachmentContent(env: Env, attachments: readonly AuthorizedAttachment[]) {
  const content = []
  for (const attachment of attachments) {
    const object = await env.R2.get(attachment.fileKey)
    if (object === null) return failure('CONFLICT', 'Attachment is no longer available.')
    content.push({
      filename: attachment.fileName,
      contentType: attachment.mime,
      content: base64(await object.arrayBuffer()),
    })
  }
  return content
}

/** Checks the caller may read the record and every attachment, and that the attachments fit in one message. */
export async function authorizeAttachments(
  payload: Payload,
  context: AuthContext,
  input: AttachmentScope,
): Promise<readonly AuthorizedAttachment[] | Response> {
  if (!(await canReadParent(payload, context, input))) return forbidden()
  const attachments = await loadAttachments(payload, input, context.user)
  if (attachments === null) return forbidden()
  const total = attachments.reduce((sum, attachment) => sum + attachment.sizeBytes, 0)
  return total > MAX_TOTAL_ATTACHMENT_BYTES ? badRequest('Attachments exceed the 5 MiB message limit.') : attachments
}
