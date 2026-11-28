import { COLLECTIONS } from '../contracts/names'
import {
  ADMIN_GROUPS,
  countField,
  jsonField,
  relationshipTo,
  selectOf,
  spikeCollection,
  stringListField,
  textField,
  titleField,
} from './fields'

const GUIDE_RECORD_TYPES = ['lead', 'deal', 'contact', 'organization', 'project', 'task']

// Markdown SOPs handed to agents; archived by status, never deleted.
export const guidesCollection = spikeCollection({
  slug: COLLECTIONS.guides,
  admin: { group: ADMIN_GROUPS.configuration, useAsTitle: 'title', defaultColumns: ['title', 'status', 'version'] },
  fields: [
    titleField(),
    { name: 'body', type: 'textarea', maxLength: 20_000 },
    selectOf('status', ['draft', 'active', 'archived'], { required: true, index: true, defaultValue: 'draft' }),
    countField('version', { required: true }),
    selectOf('recordType', GUIDE_RECORD_TYPES),
    textField('projectId', { index: true, maxLength: 64 }),
    textField('groupId', { index: true, maxLength: 64 }),
    stringListField('keywords'),
    // Last ten prior versions, newest first: {version,title,body,editedById,editedAt}.
    jsonField('history'),
    relationshipTo('updatedBy', COLLECTIONS.users),
  ],
})
