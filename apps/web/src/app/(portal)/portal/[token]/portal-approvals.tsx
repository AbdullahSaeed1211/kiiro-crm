import type { ClientContentItem, ClientDeliverable } from '@ops/module-work'
import type { ReactNode } from 'react'
import type { PortalApprovalCopy } from '../../../../i18n/client-approval-copy'
import { fill } from '../../../../i18n/locale'
import { StatusChip } from '../../../(app)/billing/status-chip'
import { ApprovalAnswer, ApproveAll } from './approval-answer'
import { DeliverablePreview } from './portal-preview'
import { formatDate, Section } from './portal-sections'
import { CommentThread } from './portal-thread'

interface Where {
  readonly token: string
  readonly copy: PortalApprovalCopy
  readonly locale: string
}

const Small = ({ children }: Readonly<{ children: ReactNode }>) => (
  <span className="text-xs text-muted-foreground">{children}</span>
)

function DeliverableContents({ item, where }: Readonly<{ item: ClientDeliverable; where: Where }>) {
  const { copy, locale } = where
  return (
    <div className="grid gap-1 text-sm">
      <span className="font-medium">{item.title}</span>
      <Small>{fill(copy.project, { name: item.projectName })}</Small>
      {item.sentAt === null ? null : <Small>{fill(copy.sentOn, { date: formatDate(locale, item.sentAt) })}</Small>}
      <DeliverablePreview item={item} token={where.token} copy={copy} />
    </div>
  )
}

function ContentContents({ item, where }: Readonly<{ item: ClientContentItem; where: Where }>) {
  const { copy, locale } = where
  return (
    <div className="grid gap-1 text-sm">
      <span className="font-medium">{item.title}</span>
      <Small>{fill(copy.project, { name: item.projectName })}</Small>
      {item.channel === null ? null : <Small>{fill(copy.channel, { channel: item.channel })}</Small>}
      {item.publishAt === null ? null : (
        <Small>{fill(copy.planned, { date: formatDate(locale, item.publishAt) })}</Small>
      )}
      {item.caption === null ? null : (
        <p className="mt-1 whitespace-pre-line break-words rounded-md bg-muted/50 p-3" aria-label={copy.caption}>
          {item.caption}
        </p>
      )}
    </div>
  )
}

function AnswerLine({
  approved,
  respondedAt,
  note,
  where,
}: Readonly<{ approved: boolean; respondedAt: number | null; note: string | null; where: Where }>) {
  const { copy, locale } = where
  return (
    <>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <StatusChip
          status={approved ? 'accepted' : 'expired'}
          label={approved ? copy.approved : copy.changesRequested}
        />
        {respondedAt === null ? null : fill(copy.answeredOn, { date: formatDate(locale, respondedAt) })}
      </span>
      {note === null ? null : <p className="text-sm">{fill(copy.yourNote, { note })}</p>}
    </>
  )
}

function Thread({
  item,
  kind,
  where,
}: Readonly<{ item: ClientDeliverable | ClientContentItem; kind: 'deliverable' | 'content'; where: Where }>) {
  return (
    <CommentThread
      comments={item.comments}
      target={{ token: where.token, kind, itemId: item.id }}
      where={{ copy: where.copy, locale: where.locale }}
    />
  )
}

function Group({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <Section title={title}>
      <ul className="divide-y overflow-hidden rounded-xl border bg-background">{children}</ul>
    </Section>
  )
}

/** What the client can approve now (deliverables and content), and the answers they already gave. */
export function ApprovalSections({
  deliverables,
  content,
  where,
}: Readonly<{ deliverables: readonly ClientDeliverable[]; content: readonly ClientContentItem[]; where: Where }>) {
  const waitingDeliverables = deliverables.filter((item) => item.status === 'sent_to_client')
  const waitingContent = content.filter((item) => item.status === 'awaiting_approval')
  const answeredDeliverables = deliverables.filter((item) => item.status !== 'sent_to_client')
  const answeredContent = content.filter((item) => item.status !== 'awaiting_approval')
  const hasWaiting = waitingDeliverables.length + waitingContent.length > 0
  const hasAnswered = answeredDeliverables.length + answeredContent.length > 0
  return (
    <>
      {hasWaiting ? (
        <Group title={where.copy.waiting}>
          {waitingContent.length > 1 ? (
            <li className="p-4">
              <ApproveAll
                token={where.token}
                items={waitingContent.map((item) => ({ id: item.id, version: item.version }))}
              />
            </li>
          ) : null}
          {waitingDeliverables.map((item) => (
            <li key={`${item.id}:${String(item.version)}`} className="grid gap-3 p-4">
              <DeliverableContents item={item} where={where} />
              <ApprovalAnswer token={where.token} kind="deliverable" itemId={item.id} version={item.version} />
              <Thread item={item} kind="deliverable" where={where} />
            </li>
          ))}
          {waitingContent.map((item) => (
            <li key={`${item.id}:${String(item.version)}`} className="grid gap-3 p-4">
              <ContentContents item={item} where={where} />
              <ApprovalAnswer token={where.token} kind="content" itemId={item.id} version={item.version} />
              <Thread item={item} kind="content" where={where} />
            </li>
          ))}
        </Group>
      ) : null}
      {hasAnswered ? (
        <Group title={where.copy.earlier}>
          {answeredDeliverables.map((item) => (
            <li key={item.id} className="grid gap-2 p-4">
              <DeliverableContents item={item} where={where} />
              <AnswerLine
                approved={item.status === 'approved'}
                respondedAt={item.respondedAt}
                note={item.responseNote}
                where={where}
              />
              <Thread item={item} kind="deliverable" where={where} />
            </li>
          ))}
          {answeredContent.map((item) => (
            <li key={item.id} className="grid gap-2 p-4">
              <ContentContents item={item} where={where} />
              <AnswerLine
                approved={item.status !== 'changes_requested'}
                respondedAt={item.respondedAt}
                note={item.responseNote}
                where={where}
              />
              <Thread item={item} kind="content" where={where} />
            </li>
          ))}
        </Group>
      ) : null}
    </>
  )
}
