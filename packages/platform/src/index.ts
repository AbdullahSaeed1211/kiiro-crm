/** Public API of @ops/platform. */
export type { RecordRef, StageTrackedRecord } from './contracts/records'
export type {
  ChangeStageCommand,
  ChangeStageInput,
  Stage,
  StageCategory,
  StageColor,
  StageTransition,
  Workflow,
} from './contracts/workflows'
export type {
  AccessResource,
  Action,
  Actor,
  Can,
  Role,
  ScopeDefinition,
  ScopeExtension,
  ScopeFilter,
  WorkProfile,
} from './contracts/access'
export type { MailAttachment, MailMessage, MailSender, StageStore, UnitOfWork } from './contracts/ports'
export type { NotificationInput, NotificationStore, NotificationType } from './contracts/notifications'
export { overdueDedupeKey, stalledDedupeKey } from './contracts/notification-keys'
export {
  ABANDONED_RUN_ERROR,
  RESOLVABLE_NOTIFICATION_TYPES,
  RETENTION,
  SYSTEM_NOTIFICATION_TYPES,
} from './contracts/retention'
export { can, inScope, isManagerUp, workProfileAllows } from './permissions/policy'
export { capabilityFlags, type CapabilityFlags, type CapabilityInput } from './permissions/capabilities'
export { createScopeFilter, MATCH_NOTHING } from './permissions/scope'
export { changeStage, type ChangeStageDeps } from './workflows/change-stage'
export {
  CUSTOM_FIELD_TYPES,
  validateCustomValues,
  visibleFields,
  type CustomFieldType,
  type CustomValue,
  type FieldDefinition,
} from './fields/custom-fields'
export { formatCsv, parseCsv, MAX_IMPORT_ROWS } from './csv'
