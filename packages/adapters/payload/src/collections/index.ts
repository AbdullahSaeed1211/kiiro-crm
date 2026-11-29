import type { CollectionConfig } from 'payload'
import { activityCollection } from './activity'
import {
  collaborationAttachmentsCollection,
  collaborationNotificationsCollection,
  commentsCollection,
  layoutsCollection,
  notificationPrefsCollection,
  savedViewsCollection,
} from './collaboration'
import { contactsCollection } from './contacts'
import { dealsCollection } from './deals'
import { emailMessagesCollection } from './email-messages'
import { fieldDefinitionsCollection } from './config'
import { jobRunsCollection } from './job-runs'
import { ruleRunsCollection } from './rule-runs'
import { timeEntriesCollection } from './time-entries'
import { attendanceCollection } from './attendance'
import { guidesCollection } from './guides'
import { auditEventsCollection } from './audit-events'
import { billingDocumentsCollection } from './billing-documents'
import { portalLinksCollection } from './portal-links'
import { campaignQueueCollection } from './campaign-queue'
import { callLogsCollection, contentItemsCollection, deliverablesCollection } from './agency-work'
import { approvalCommentsCollection } from './approval-comments'
import { demoManifestsCollection } from './demo-manifests'
import { webhookDeliveriesCollection } from './webhook-deliveries'
import { scheduleItemsCollection } from './schedule-items'
import { intakeFormsCollection, intakeSubmissionsCollection } from './intake'
import { leadsCollection } from './leads'
import { lostReasonsCollection, sourcesCollection } from './lookups'
import { organizationsCollection } from './organizations'
import { projectsCollection } from './projects'
import { stageTransitionsCollection } from './stage-transitions'
import { tasksCollection } from './tasks'
import { taskDayPlansCollection } from './task-day-plans'
import { currentFocusCollection } from './current-focus'
import { presenceCollection } from './presence'
import { oauthClientsCollection, oauthGrantsCollection } from './oauth'
import { invitationsCollection, peopleGroupsCollection, peopleUsersCollection } from './people'
import { workflowsCollection } from './workflows'
import {
  voiceCallsCollection,
  voiceCallLegsCollection,
  voiceDevicesCollection,
  voiceEventsCollection,
  voiceNumbersCollection,
  voiceOperationsCollection,
  voiceSettingsCollection,
} from './voice'

export { ADMIN_GROUPS } from './fields'
export { settingsGlobal } from './settings'

/**
 * Every spike collection in admin navigation order: People, Records, Configuration, System (spec §17.13).
 * Read-only because Payload appends its own collections to the array it is given; pass `[...spikeCollections]`.
 */
export const spikeCollections: readonly CollectionConfig[] = [
  peopleUsersCollection,
  peopleGroupsCollection,
  invitationsCollection,
  organizationsCollection,
  contactsCollection,
  leadsCollection,
  dealsCollection,
  projectsCollection,
  tasksCollection,
  taskDayPlansCollection,
  currentFocusCollection,
  presenceCollection,
  workflowsCollection,
  fieldDefinitionsCollection,
  savedViewsCollection,
  layoutsCollection,
  sourcesCollection,
  lostReasonsCollection,
  notificationPrefsCollection,
  intakeFormsCollection,
  intakeSubmissionsCollection,
  activityCollection,
  stageTransitionsCollection,
  commentsCollection,
  collaborationAttachmentsCollection,
  collaborationNotificationsCollection,
  emailMessagesCollection,
  jobRunsCollection,
  ruleRunsCollection,
  timeEntriesCollection,
  attendanceCollection,
  webhookDeliveriesCollection,
  demoManifestsCollection,
  auditEventsCollection,
  billingDocumentsCollection,
  portalLinksCollection,
  campaignQueueCollection,
  callLogsCollection,
  deliverablesCollection,
  contentItemsCollection,
  approvalCommentsCollection,
  scheduleItemsCollection,
  voiceSettingsCollection,
  voiceNumbersCollection,
  voiceCallsCollection,
  voiceCallLegsCollection,
  voiceDevicesCollection,
  voiceEventsCollection,
  voiceOperationsCollection,
  guidesCollection,
  oauthClientsCollection,
  oauthGrantsCollection,
]
