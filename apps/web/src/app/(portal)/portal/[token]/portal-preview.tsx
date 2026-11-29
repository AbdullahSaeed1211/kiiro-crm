import type { ClientDeliverable } from '@ops/module-work'
import { buttonVariants } from '@ops/ui/components/ui/button'
import type { PortalApprovalCopy } from '../../../../i18n/client-approval-copy'
import { fill } from '../../../../i18n/locale'
import { fileSizeLabel, isPreviewImage, webLinkOf } from '../../../../server/billing/portal-format'

/** What the client looks at before answering: the description, an Open button for the link and the attached file. */
export function DeliverablePreview({
  item,
  token,
  copy,
}: Readonly<{ item: ClientDeliverable; token: string; copy: PortalApprovalCopy }>) {
  const link = webLinkOf(item.linkUrl)
  const { attachment } = item
  const fileUrl = attachment === null ? '' : `/portal/${token}/files/${attachment.id}`
  return (
    <>
      {item.description === null ? null : (
        <p className="mt-1 whitespace-pre-line break-words rounded-md bg-muted/50 p-3" aria-label={copy.about}>
          {item.description}
        </p>
      )}
      {attachment !== null && isPreviewImage(attachment.mime) ? (
        <img
          src={fileUrl}
          alt={attachment.name}
          className="mt-1 max-h-96 w-full rounded-md border bg-muted/30 object-contain"
        />
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {link === undefined ? null : (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {copy.openLink}
          </a>
        )}
        {attachment === null ? null : (
          <a
            href={fileUrl}
            download={attachment.name}
            className="text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {fill(copy.download, { name: attachment.name, size: fileSizeLabel(attachment.sizeBytes) })}
          </a>
        )}
      </div>
    </>
  )
}
