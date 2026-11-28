import type { RequestContext } from '../container'
import { withDecisionNames } from '../crm/directory/decisions'
import { emailMessage } from '../crm/directory/normalize'
import { loadPeople } from '../people'

type Collection = 'organizations' | 'contacts' | 'leads' | 'deals' | 'projects' | 'tasks'
const COLLECTIONS: Readonly<Record<string, Collection | undefined>> = {
  organization: 'organizations',
  contact: 'contacts',
  lead: 'leads',
  deal: 'deals',
  project: 'projects',
  task: 'tasks',
}
const FREE_MAIL = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'aol.com',
  'proton.me',
])

type Row = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const idOf = (value: unknown): string =>
  typeof value === 'object' && value !== null ? str((value as Row).id) : str(value)

/** True when the user can read the record; every read below starts here so a hidden record looks absent. */
async function canReadRecord(context: RequestContext, type: string, id: string): Promise<boolean> {
  const collection = COLLECTIONS[type]
  if (collection === undefined || id === '') return false
  const found = await context.payload.find({
    collection,
    where: { id: { equals: id } },
    limit: 1,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user: context.req.user,
    req: context.req,
  })
  return found.docs.length > 0
}

export interface RecordRef {
  readonly recordType: string
  readonly recordId: string
}

/** The newest `limit` comments on a record, oldest first; null when the record is not visible. */
export async function listRecordComments(context: RequestContext, ref: RecordRef, limit: number) {
  if (!(await canReadRecord(context, ref.recordType, ref.recordId))) return null
  return recentComments(context, ref, limit)
}

/** The newest `limit` comments on a record the caller has already been shown, oldest first. */
export async function recentComments(context: RequestContext, ref: RecordRef, limit: number) {
  const found = await context.payload.find({
    collection: 'comments' as never,
    where: {
      and: [
        { recordType: { equals: ref.recordType } },
        { recordId: { equals: ref.recordId } },
        { deletedAt: { exists: false } },
      ],
    },
    sort: '-createdAt',
    limit,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req: context.req,
  })
  const rows = found.docs as unknown as Row[]
  const people = await loadPeople(
    context,
    rows.map((row) => idOf(row.author)),
  )
  return rows
    .map((row) => ({
      id: str(row.id),
      authorId: idOf(row.author),
      authorName: people.get(idOf(row.author))?.name ?? 'Someone',
      body: str(row.body),
      createdAt: Date.parse(str(row.createdAt)),
    }))
    .reverse()
}

const trimmedData = (value: unknown): { data?: string } => {
  const raw = JSON.stringify(value ?? null)
  return raw === 'null' || raw === '{}' ? {} : { data: raw.slice(0, 500) }
}

function activityEvent(row: Row, people: ReadonlyMap<string, { readonly name: string }>) {
  const actorId = idOf(row.actor) || null
  return {
    verb: str(row.verb),
    actorId,
    actorName: actorId === null ? null : (people.get(actorId)?.name ?? 'Someone'),
    at: typeof row.occurredAt === 'number' ? row.occurredAt : 0,
    ...trimmedData(row.data),
  }
}

/** The newest `limit` activity events of a record; null when the record is not visible. */
export async function listRecordActivity(context: RequestContext, ref: RecordRef, limit: number) {
  if (!(await canReadRecord(context, ref.recordType, ref.recordId))) return null
  const found = await context.payload.find({
    collection: 'activity',
    where: { and: [{ recordType: { equals: ref.recordType } }, { recordId: { equals: ref.recordId } }] },
    sort: '-occurredAt',
    limit,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req: context.req,
  })
  const rows = found.docs as unknown as Row[]
  const people = await loadPeople(
    context,
    rows.map((row) => idOf(row.actor)),
  )
  return rows.map((row) => activityEvent(row, people))
}

/** The newest `limit` emails on a record with bodies cut to 4000 characters; null when the record is not visible. */
export async function listRecordEmail(context: RequestContext, ref: RecordRef, limit: number) {
  if (!(await canReadRecord(context, ref.recordType, ref.recordId))) return null
  const found = await context.payload.find({
    collection: 'emailMessages',
    where: { and: [{ recordType: { equals: ref.recordType } }, { recordId: { equals: ref.recordId } }] },
    sort: '-occurredAt',
    limit,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req: context.req,
  })
  const messages = await withDecisionNames(
    context,
    found.docs.flatMap((doc) => {
      const message = emailMessage(doc as unknown as Row, String(context.actor.id))
      return message === null ? [] : [message]
    }),
  )
  return messages.map((message) => ({
    id: message.id,
    direction: message.direction,
    from: message.from,
    to: message.to,
    subject: message.subject,
    text: message.textBody.slice(0, 4000),
    at: message.occurredAt,
    status: message.status,
    read: message.isRead,
    decision: message.decision,
  }))
}

const MATCH_LIMIT = 5
const title = (...parts: unknown[]) => parts.map(str).filter(Boolean).join(' ')

/** Whether an organization belongs to the email's domain by its email or website. */
function inDomain(row: Row, domain: string): boolean {
  const site =
    str(row.website)
      .toLowerCase()
      .replace(/^https?:\/\/(www\.)?/u, '')
      .split('/')[0] ?? ''
  return str(row.email).toLowerCase().endsWith(`@${domain}`) || site === domain || site.endsWith(`.${domain}`)
}

/** Contacts, leads and organizations the user can see that an email address belongs to. */
export async function matchRecordsByEmail(context: RequestContext, rawEmail: string) {
  const email = rawEmail.trim().toLowerCase()
  const domain = email.slice(email.lastIndexOf('@') + 1)
  const byDomain = domain !== '' && !FREE_MAIL.has(domain)
  const base = {
    limit: 25,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    user: context.req.user,
    req: context.req,
  } as const
  const emailWhere = { email: { like: email } }
  const orgWhere = byDomain
    ? { or: [emailWhere, { email: { like: `@${domain}` } }, { website: { like: domain } }] }
    : emailWhere
  const [contacts, leads, orgs] = await Promise.all([
    context.payload.find({ ...base, collection: 'contacts', where: emailWhere }),
    context.payload.find({ ...base, collection: 'leads', where: emailWhere }),
    context.payload.find({ ...base, collection: 'organizations', where: orgWhere }),
  ])
  const exact = (row: Row) => str(row.email).toLowerCase() === email
  const orgMatch = (row: Row) => exact(row) || (byDomain && inDomain(row, domain))
  const rows = (found: { docs: unknown[] }) => found.docs as Row[]
  return [
    ...rows(contacts)
      .filter(exact)
      .map((r) => ({ recordType: 'contact', id: str(r.id), title: title(r.firstName, r.lastName) || email })),
    ...rows(leads)
      .filter(exact)
      .map((r) => ({ recordType: 'lead', id: str(r.id), title: str(r.title) || title(r.firstName, r.lastName) })),
    ...rows(orgs)
      .filter(orgMatch)
      .map((r) => ({ recordType: 'organization', id: str(r.id), title: str(r.name) })),
  ].slice(0, MATCH_LIMIT)
}
