import {
  createGuideSchema,
  GUIDE_RECORD_TYPES,
  GUIDE_STATUSES,
  restoreGuideSchema,
  revertGuideSchema,
  updateGuideSchema,
} from '@ops/module-work'

export const GUIDE_CONTRACTS = {
  'guides.list': {
    method: 'GET',
    path: '/api/v1/guides',
    summary: 'SOP guides without bodies, newest first; archived only with ?status=archived.',
    query: [
      { name: 'q', description: 'Title contains.' },
      { name: 'recordType', description: 'Applies to this record type.', schema: { enum: [...GUIDE_RECORD_TYPES] } },
      { name: 'status', description: 'Filter by status.', schema: { enum: [...GUIDE_STATUSES] } },
      { name: 'limit', description: 'Rows, 1-50 (default 20).', schema: { type: 'integer', minimum: 1, maximum: 50 } },
    ],
    success: 200,
  },
  'guides.match': {
    method: 'GET',
    path: '/api/v1/guides/match',
    summary: 'Up to 3 active guides for ?taskId=, most specific first; bodies capped at 6000 chars.',
    query: [{ name: 'taskId', description: 'Task the agent is working on.' }],
    success: 200,
  },
  'guides.get': {
    method: 'GET',
    path: '/api/v1/guides/:id',
    summary: 'One guide with its Markdown body; history lists prior version numbers.',
    success: 200,
  },
  'guides.create': {
    method: 'POST',
    path: '/api/v1/guides',
    summary: 'Create a guide; starts as draft, only owners and managers may create it active.',
    body: createGuideSchema,
    success: 201,
  },
  'guides.update': {
    method: 'PATCH',
    path: '/api/v1/guides/:id',
    summary: 'Edit a guide at expectedUpdatedAt; content edits bump version and keep the last 10 versions.',
    body: updateGuideSchema.omit({ guideId: true }),
    success: 200,
  },
  'guides.revert': {
    method: 'POST',
    path: '/api/v1/guides/:id/revert',
    summary: 'Restore a prior version as a new version.',
    body: revertGuideSchema.omit({ guideId: true }),
    success: 200,
  },
  'guides.archive': {
    method: 'DELETE',
    path: '/api/v1/guides/:id',
    summary: 'Archive a guide (owners and managers); ?expectedUpdatedAt= guards a stale copy.',
    query: [{ name: 'expectedUpdatedAt', description: 'Version the caller last read.' }],
    success: 200,
  },
  'guides.restore': {
    method: 'POST',
    path: '/api/v1/guides/:id/restore',
    summary: 'Bring an archived guide back as active (owners and managers).',
    body: restoreGuideSchema.omit({ guideId: true }),
    success: 200,
  },
} as const
