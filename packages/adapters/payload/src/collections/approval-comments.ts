import { COLLECTIONS } from '../contracts/names'
import { agencyCollection, projectAccess } from './agency-work'
import { ADMIN_GROUPS, epochMs, relationshipTo, textField } from './fields'

// A thread per deliverable or content item, written by staff and by the client's portal link.
export const approvalCommentsCollection = agencyCollection({
  slug: COLLECTIONS.approvalComments,
  admin: { group: ADMIN_GROUPS.records, useAsTitle: 'body', defaultColumns: ['subjectType', 'side', 'authorName'] },
  fields: [
    relationshipTo('project', COLLECTIONS.projects, { required: true, index: true }),
    { name: 'subjectType', type: 'select', options: ['deliverable', 'content'], required: true },
    textField('subjectId', { required: true, index: true, maxLength: 64 }),
    { name: 'side', type: 'select', options: ['client', 'staff'], required: true },
    relationshipTo('authorUser', COLLECTIONS.users),
    relationshipTo('authorContact', COLLECTIONS.contacts),
    textField('authorName', { required: true, maxLength: 200 }),
    { name: 'body', type: 'textarea', required: true, maxLength: 5_000 },
    epochMs('occurredAt', { required: true }),
  ],
  indexes: [{ fields: ['subjectType', 'subjectId', 'occurredAt'] }],
  access: projectAccess,
})
