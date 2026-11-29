import * as migration_20260913_131654_initial from './20260913_131654_initial';
import * as migration_20261117_150000_voice from './20261117_150000_voice';
import * as migration_20261118_090000_voice_activity from './20261118_090000_voice_activity';
import * as migration_20261118_100000_voice_recovery from './20261118_100000_voice_recovery';
import * as migration_20261128_130000_oauth from './20261128_130000_oauth';
import * as migration_20261129_090000_task_request_key from './20261129_090000_task_request_key';
import * as migration_20261129_100000_send_approval from './20261129_100000_send_approval';
import * as migration_20261129_110000_deliverable_portal_response from './20261129_110000_deliverable_portal_response';
import * as migration_20261129_120000_notification_and_job_hygiene from './20261129_120000_notification_and_job_hygiene';
import * as migration_20261129_130000_approval_comments from './20261129_130000_approval_comments';
import * as migration_20260913_192616_m2_crm from './20260913_192616_m2_crm';
import * as migration_20260914_101142_m3_completion from './20260914_101142_m3_completion';
import * as migration_20260914_160000_brand_assets from './20260914_160000_brand_assets';
import * as migration_20260915_090000_workspace_search from './20260915_090000_workspace_search';
import * as migration_20260916_090000_email_read_state from './20260916_090000_email_read_state';
import * as migration_20260927_090000_stage_requirements from './20260927_090000_stage_requirements';
import * as migration_20260927_120000_playbooks from './20260927_120000_playbooks';
import * as migration_20260930_090000_lead_next_action from './20260930_090000_lead_next_action';
import * as migration_20260930_150000_sales_settings from './20260930_150000_sales_settings';
import * as migration_20260930_190000_intake_form_fields from './20260930_190000_intake_form_fields';
import * as migration_20261001_090000_record_archive from './20261001_090000_record_archive';
import * as migration_20261001_120000_webhooks from './20261001_120000_webhooks';
import * as migration_20261001_150000_two_factor from './20261001_150000_two_factor';
import * as migration_20261001_170000_calendar_feed from './20261001_170000_calendar_feed';
import * as migration_20261001_190000_task_repeat from './20261001_190000_task_repeat';
import * as migration_20261001_210000_api_tokens from './20261001_210000_api_tokens';
import * as migration_20261001_230000_time_entries from './20261001_230000_time_entries';
import * as migration_20261001_235000_webhook_deliveries from './20261001_235000_webhook_deliveries';
import * as migration_20261002_090000_demo_manifests from './20261002_090000_demo_manifests';
import * as migration_20261002_150000_campaign_queue from './20261002_150000_campaign_queue';
import * as migration_20261002_180000_work_archive from './20261002_180000_work_archive';
import * as migration_20261003_090000_audit_events from './20261003_090000_audit_events';
import * as migration_20261003_130000_billing_documents from './20261003_130000_billing_documents';
import * as migration_20261007_090000_task_owner_only from './20261007_090000_task_owner_only';
import * as migration_20261020_202916_agency_workflows from './20261020_202916_agency_workflows';
import * as migration_20261020_205729_agency_content_drafts from './20261020_205729_agency_content_drafts';
import * as migration_20261020_213109_sales_schedules_profiles from './20261020_213109_sales_schedules_profiles';
import * as migration_20261020_213831_intake_lead_recovery from './20261020_213831_intake_lead_recovery';

import * as migration_20261022_090000_attendance from './20261022_090000_attendance';
import * as migration_20261022_150000_monthly_work_orders from './20261022_150000_monthly_work_orders';
import * as migration_20261029_195615 from './20261029_195615';
import * as migration_20261105_090000_portal_links from './20261105_090000_portal_links';
import * as migration_20261105_150000_automation_rules from './20261105_150000_automation_rules';
import * as migration_20261113_090000_current_focus from './20261113_090000_current_focus';
import * as migration_20261113_120000_presence from './20261113_120000_presence';
import * as migration_20261116_090000_task_responsibility from './20261116_090000_task_responsibility';

import * as migration_20261117_090000_lead_creator from './20261117_090000_lead_creator';
import * as migration_20261128_100000_task_queue from './20261128_100000_task_queue';
import * as migration_20261128_110000_guides from './20261128_110000_guides';
import * as migration_20261128_120000_agent_members from './20261128_120000_agent_members';

export const migrations = [
  {
    up: migration_20260913_131654_initial.up,
    down: migration_20260913_131654_initial.down,
    name: '20260913_131654_initial',
  },
  {
    up: migration_20260913_192616_m2_crm.up,
    down: migration_20260913_192616_m2_crm.down,
    name: '20260913_192616_m2_crm',
  },
  {
    up: migration_20260914_101142_m3_completion.up,
    down: migration_20260914_101142_m3_completion.down,
    name: '20260914_101142_m3_completion',
  },
  {
    up: migration_20260914_160000_brand_assets.up,
    down: migration_20260914_160000_brand_assets.down,
    name: '20260914_160000_brand_assets',
  },
  {
    up: migration_20260915_090000_workspace_search.up,
    down: migration_20260915_090000_workspace_search.down,
    name: '20260915_090000_workspace_search',
  },
  {
    up: migration_20260916_090000_email_read_state.up,
    down: migration_20260916_090000_email_read_state.down,
    name: '20260916_090000_email_read_state',
  },
  {
    up: migration_20260927_090000_stage_requirements.up,
    down: migration_20260927_090000_stage_requirements.down,
    name: '20260927_090000_stage_requirements',
  },
  {
    up: migration_20260927_120000_playbooks.up,
    down: migration_20260927_120000_playbooks.down,
    name: '20260927_120000_playbooks',
  },
  {
    up: migration_20260930_090000_lead_next_action.up,
    down: migration_20260930_090000_lead_next_action.down,
    name: '20260930_090000_lead_next_action',
  },
  {
    up: migration_20260930_150000_sales_settings.up,
    down: migration_20260930_150000_sales_settings.down,
    name: '20260930_150000_sales_settings',
  },
  {
    up: migration_20260930_190000_intake_form_fields.up,
    down: migration_20260930_190000_intake_form_fields.down,
    name: '20260930_190000_intake_form_fields',
  },
  {
    up: migration_20261001_090000_record_archive.up,
    down: migration_20261001_090000_record_archive.down,
    name: '20261001_090000_record_archive',
  },
  {
    up: migration_20261001_120000_webhooks.up,
    down: migration_20261001_120000_webhooks.down,
    name: '20261001_120000_webhooks',
  },
  {
    up: migration_20261001_150000_two_factor.up,
    down: migration_20261001_150000_two_factor.down,
    name: '20261001_150000_two_factor',
  },
  {
    up: migration_20261001_170000_calendar_feed.up,
    down: migration_20261001_170000_calendar_feed.down,
    name: '20261001_170000_calendar_feed',
  },
  {
    up: migration_20261001_190000_task_repeat.up,
    down: migration_20261001_190000_task_repeat.down,
    name: '20261001_190000_task_repeat',
  },
  {
    up: migration_20261001_210000_api_tokens.up,
    down: migration_20261001_210000_api_tokens.down,
    name: '20261001_210000_api_tokens',
  },
  {
    up: migration_20261001_230000_time_entries.up,
    down: migration_20261001_230000_time_entries.down,
    name: '20261001_230000_time_entries',
  },
  {
    up: migration_20261001_235000_webhook_deliveries.up,
    down: migration_20261001_235000_webhook_deliveries.down,
    name: '20261001_235000_webhook_deliveries',
  },
  {
    up: migration_20261002_090000_demo_manifests.up,
    down: migration_20261002_090000_demo_manifests.down,
    name: '20261002_090000_demo_manifests',
  },
  {
    up: migration_20261002_150000_campaign_queue.up,
    down: migration_20261002_150000_campaign_queue.down,
    name: '20261002_150000_campaign_queue',
  },
  {
    up: migration_20261002_180000_work_archive.up,
    down: migration_20261002_180000_work_archive.down,
    name: '20261002_180000_work_archive',
  },
  {
    up: migration_20261003_090000_audit_events.up,
    down: migration_20261003_090000_audit_events.down,
    name: '20261003_090000_audit_events',
  },
  {
    up: migration_20261003_130000_billing_documents.up,
    down: migration_20261003_130000_billing_documents.down,
    name: '20261003_130000_billing_documents',
  },
  {
    up: migration_20261007_090000_task_owner_only.up,
    down: migration_20261007_090000_task_owner_only.down,
    name: '20261007_090000_task_owner_only',
  },
  {
    up: migration_20261020_202916_agency_workflows.up,
    down: migration_20261020_202916_agency_workflows.down,
    name: '20261020_202916_agency_workflows',
  },
  {
    up: migration_20261020_205729_agency_content_drafts.up,
    down: migration_20261020_205729_agency_content_drafts.down,
    name: '20261020_205729_agency_content_drafts',
  },
  {
    up: migration_20261020_213109_sales_schedules_profiles.up,
    down: migration_20261020_213109_sales_schedules_profiles.down,
    name: '20261020_213109_sales_schedules_profiles',
  },
  {
    up: migration_20261020_213831_intake_lead_recovery.up,
    down: migration_20261020_213831_intake_lead_recovery.down,
    name: '20261020_213831_intake_lead_recovery'
  },
  { up: migration_20261022_090000_attendance.up, down: migration_20261022_090000_attendance.down, name: '20261022_090000_attendance' },
  { up: migration_20261022_150000_monthly_work_orders.up, down: migration_20261022_150000_monthly_work_orders.down, name: '20261022_150000_monthly_work_orders' },
  { up: migration_20261029_195615.up, down: migration_20261029_195615.down, name: '20261029_195615' },
  { up: migration_20261105_090000_portal_links.up, down: migration_20261105_090000_portal_links.down, name: '20261105_090000_portal_links' },
  { up: migration_20261105_150000_automation_rules.up, down: migration_20261105_150000_automation_rules.down, name: '20261105_150000_automation_rules' },
  { up: migration_20261113_090000_current_focus.up, down: migration_20261113_090000_current_focus.down, name: '20261113_090000_current_focus' },
  { up: migration_20261113_120000_presence.up, down: migration_20261113_120000_presence.down, name: '20261113_120000_presence' },
  { up: migration_20261116_090000_task_responsibility.up, down: migration_20261116_090000_task_responsibility.down, name: '20261116_090000_task_responsibility' },
  { up: migration_20261117_090000_lead_creator.up, down: migration_20261117_090000_lead_creator.down, name: '20261117_090000_lead_creator' },
  { up: migration_20261117_150000_voice.up, down: migration_20261117_150000_voice.down, name: '20261117_150000_voice' },
  { up: migration_20261118_090000_voice_activity.up, down: migration_20261118_090000_voice_activity.down, name: '20261118_090000_voice_activity' },
  { up: migration_20261118_100000_voice_recovery.up, down: migration_20261118_100000_voice_recovery.down, name: '20261118_100000_voice_recovery' },
  { up: migration_20261128_100000_task_queue.up, down: migration_20261128_100000_task_queue.down, name: '20261128_100000_task_queue' },
  { up: migration_20261128_110000_guides.up, down: migration_20261128_110000_guides.down, name: '20261128_110000_guides' },
  { up: migration_20261128_120000_agent_members.up, down: migration_20261128_120000_agent_members.down, name: '20261128_120000_agent_members' },
  { up: migration_20261128_130000_oauth.up, down: migration_20261128_130000_oauth.down, name: '20261128_130000_oauth' },
  { up: migration_20261129_090000_task_request_key.up, down: migration_20261129_090000_task_request_key.down, name: '20261129_090000_task_request_key' },
  { up: migration_20261129_100000_send_approval.up, down: migration_20261129_100000_send_approval.down, name: '20261129_100000_send_approval' },
  { up: migration_20261129_110000_deliverable_portal_response.up, down: migration_20261129_110000_deliverable_portal_response.down, name: '20261129_110000_deliverable_portal_response' },
  { up: migration_20261129_120000_notification_and_job_hygiene.up, down: migration_20261129_120000_notification_and_job_hygiene.down, name: '20261129_120000_notification_and_job_hygiene' },
  { up: migration_20261129_130000_approval_comments.up, down: migration_20261129_130000_approval_comments.down, name: '20261129_130000_approval_comments' },
];
