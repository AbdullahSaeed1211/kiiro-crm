import { saveViewSchema } from '../saved-views/saved-views'
import type { ApiContract, ApiQueryParam } from './contract-types'

const RECORD_TYPE = { type: 'string', enum: ['organization', 'contact', 'lead', 'deal', 'project', 'task'] }

const RANGE_QUERY: readonly ApiQueryParam[] = [
  {
    name: 'range',
    description: '7d, 30d (default), 90d, ytd or custom; custom needs from and to.',
    schema: { type: 'string', enum: ['7d', '30d', '90d', 'ytd', 'custom'] },
  },
  { name: 'from', description: 'First day as YYYY-MM-DD, with range=custom.' },
  { name: 'to', description: 'Last day as YYYY-MM-DD, with range=custom.' },
]

const FOR_MANAGERS = 'Owners and managers only; 403 for staff.'

// Reports (the Figures page) and saved views (spec §12.3).
export const INSIGHTS_CONTRACTS = {
  'reports.pipeline': {
    method: 'GET',
    path: '/api/v1/reports/pipeline',
    summary: `Open pipeline, deals and leads by stage, lead sources and win rate as chart-ready series: { range: null, currency, totals, series: { name: { docs, points: [{ label, value, ... }] } } }. ${FOR_MANAGERS}`,
    success: 200,
  },
  'reports.revenue': {
    method: 'GET',
    path: '/api/v1/reports/revenue',
    summary: `Revenue won per calendar month for deals closed in the range: { range, currency, totals, series }. ${FOR_MANAGERS}`,
    query: RANGE_QUERY,
    success: 200,
  },
  'reports.figures': {
    method: 'GET',
    path: '/api/v1/reports/figures',
    summary: `The Figures page totals, per-person table (tasks, leads, deals, pipeline) and lead sources for the range: { range, currency, totals, tables, series }. ${FOR_MANAGERS}`,
    query: RANGE_QUERY,
    success: 200,
  },
  'reports.time': {
    method: 'GET',
    path: '/api/v1/reports/time',
    summary: `Minutes logged in the range by person and by project: { range, totals, series }. ${FOR_MANAGERS}`,
    query: RANGE_QUERY,
    success: 200,
  },
  'reports.retainers': {
    method: 'GET',
    path: '/api/v1/reports/retainers',
    summary: `Recurring tasks and logged time of retainer projects in the range: { range, tables }. ${FOR_MANAGERS}`,
    query: RANGE_QUERY,
    success: 200,
  },
  'views.list': {
    method: 'GET',
    path: '/api/v1/views',
    summary:
      'Saved views of a record type you can see, shared and your own: { views: [{ id, recordType, name, kind, ownerId, filter, sort, columns, pinned, isDefault }] }; ownerId null is shared.',
    query: [
      { name: 'recordType', description: 'organization, contact, lead, deal, project or task.', schema: RECORD_TYPE },
    ],
    success: 200,
  },
  'views.save': {
    method: 'POST',
    path: '/api/v1/views',
    summary:
      'Save a view as yours, or with shared: true for everyone (owners and managers only; 403 otherwise). Returns { id }.',
    body: saveViewSchema,
    success: 201,
  },
  'views.delete': {
    method: 'DELETE',
    path: '/api/v1/views/:id',
    summary: 'Delete a view you own, or a shared one as an owner or manager; 404 when you cannot see it.',
    success: 200,
  },
} as const satisfies Readonly<Record<string, ApiContract>>
