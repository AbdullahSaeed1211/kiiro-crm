import { getCloudflareContext } from '@opennextjs/cloudflare'
import { sanitizeFileName } from '../../../../../../../packages/adapters/payload/src/collaboration/files'
import { portalFileFor } from '../../../billing/portal-approval'
import { isPreviewImage } from '../../../billing/portal-format'

/** One answer for every reason a link may not open a file, so nothing says which it was. */
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } })

function headers(file: { readonly mime: string; readonly name: string }): Headers {
  const inline = isPreviewImage(file.mime)
  const encoded = encodeURIComponent(file.name).replaceAll("'", '%27')
  return new Headers({
    'Content-Type': file.mime,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${sanitizeFileName(file.name)}"; filename*=UTF-8''${encoded}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, no-store',
  })
}

/** `GET /portal/:token/files/:attachmentId`: a file on a deliverable the link's company can see, read-only. */
export async function GET(
  _request: Request,
  { params }: Readonly<{ params: Promise<{ token: string; attachmentId: string }> }>,
): Promise<Response> {
  const { token, attachmentId } = await params
  try {
    const file = await portalFileFor({ token, attachmentId })
    if (file === undefined) return notFound()
    const { env } = await getCloudflareContext({ async: true })
    const object = await env.R2.get(file.storageKey)
    return object === null ? notFound() : new Response(object.body, { headers: headers(file) })
  } catch {
    return notFound()
  }
}
