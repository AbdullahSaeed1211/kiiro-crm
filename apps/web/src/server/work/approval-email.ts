import { APPROVAL_MESSAGE_COPY } from '../../i18n/client-approval-copy'
import { catalogFor, fill } from '../../i18n/locale'

export interface ApprovalEmailInput {
  readonly locale: string
  readonly agency: string
  readonly contactName: string
  readonly project: string
  readonly note: string | undefined
  readonly link: string
  readonly expiresAt: number
}

export interface BatchItem {
  readonly title: string
  readonly channel: string | null
  readonly publishAt: number | null
}

const tag = (locale: string): string => (locale === 'es' ? 'es-ES' : 'en-US')

function shared(input: ApprovalEmailInput) {
  const copy = catalogFor(APPROVAL_MESSAGE_COPY, input.locale)
  const note = input.note === undefined || input.note === '' ? '' : fill(copy.noteParagraph, { note: input.note })
  const date = new Intl.DateTimeFormat(tag(input.locale), { dateStyle: 'long', timeZone: 'UTC' }).format(
    input.expiresAt,
  )
  const name = input.contactName === '' ? copy.greetingFallback : input.contactName
  return { copy, values: { name, agency: input.agency, project: input.project, note, link: input.link, date } }
}

/** The approval email for one deliverable: short and plain, with the title, the project, a note, the link and its expiry. */
export function approvalEmail(input: ApprovalEmailInput & { readonly title: string }) {
  const { copy, values } = shared(input)
  return {
    subject: fill(copy.subject, { title: input.title }),
    textBody: fill(copy.body, { ...values, title: input.title }),
  }
}

/** The approval email for a batch of content items: one message, one link, one line per item. */
export function approvalBatchEmail(input: ApprovalEmailInput & { readonly items: readonly BatchItem[] }) {
  const { copy, values } = shared(input)
  const lines = input.items.map((item) => {
    const when =
      item.publishAt === null
        ? copy.unscheduled
        : new Intl.DateTimeFormat(tag(input.locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(item.publishAt)
    const detail = item.channel === null || item.channel === '' ? when : `${item.channel}, ${when}`
    return fill(copy.batchLine, { title: item.title, detail })
  })
  const count = input.items.length
  return {
    subject: fill(copy.batchSubject, { count, project: input.project }),
    textBody: fill(copy.batchBody, { ...values, count, title: lines.join('\n') }),
  }
}

/** The text shown in place of the live link in a preview. */
export const approvalLinkPlaceholder = (locale: string): string =>
  catalogFor(APPROVAL_MESSAGE_COPY, locale).linkPlaceholder
