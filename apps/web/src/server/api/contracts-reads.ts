import { logEmailSchema } from '@ops/module-mail'
import { addTimeSchema } from '../time/schema'
import type { ApiContract } from './contract-types'

const RECORD_TYPE = { type: 'string', enum: ['organization', 'contact', 'lead', 'deal', 'project', 'task'] }
const limit = (max: number, fallback: number) => ({
  name: 'limit',
  description: `Rows to return, 1 to ${String(max)}.`,
  schema: { type: 'integer', minimum: 1, maximum: max, default: fallback },
})

/** Read endpoints and external-email ingest for API clients and agents. */
export const READ_CONTRACTS = {
  'comments.list': {
    method: 'GET',
    path: '/api/v1/comments',
    summary: 'Notes on a record, oldest first: {comments:[{id,authorId,authorName,body,createdAt}]}. 404 when hidden.',
    query: [
      { name: 'recordType', description: 'organization, contact, lead, deal, project or task.', schema: RECORD_TYPE },
      { name: 'recordId', description: 'The record id.' },
      limit(50, 20),
    ],
    success: 200,
  },
  'records.activity': {
    method: 'GET',
    path: '/api/v1/records/:type/:id/activity',
    summary: 'Record history, newest first: {events:[{verb,actorId,actorName,at,data}]}. 404 when hidden.',
    query: [limit(50, 20)],
    success: 200,
  },
  'records.match': {
    method: 'GET',
    path: '/api/v1/records/match',
    summary:
      'Find contacts, leads and organizations for an email address or its domain: {records:[{recordType,id,title}]}.',
    query: [{ name: 'email', description: 'An email address.' }],
    success: 200,
  },
  'email.list': {
    method: 'GET',
    path: '/api/v1/email',
    summary:
      'Emails and texts on a record, newest first, sent and received: {messages:[{id,direction,from,to,subject,text,at,status,read,decision}]}. status is pending_approval or rejected for an agent send a person has not approved; decision is {byId,byName,at,reason} once an owner or manager decided, else null.',
    query: [
      { name: 'recordType', description: 'organization, contact, lead, deal, project or task.', schema: RECORD_TYPE },
      { name: 'recordId', description: 'The record id.' },
      limit(20, 10),
    ],
    success: 200,
  },
  'email.log': {
    method: 'POST',
    path: '/api/v1/email/log',
    summary:
      'File an email that already happened (not sent) on a record; messageId is the idempotency key, a repeat returns {id,duplicate:true} with 200.',
    body: logEmailSchema,
    success: 201,
  },
  'time.add': {
    method: 'POST',
    path: '/api/v1/time',
    summary: 'Log minutes of work on a task you can open; day defaults to today (UTC).',
    body: addTimeSchema,
    success: 201,
  },
} as const satisfies Readonly<Record<string, ApiContract>>
