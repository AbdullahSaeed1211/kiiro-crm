/** Public API of @ops/module-intake. */
export {
  INTAKE_PAYLOAD_MAX_BYTES,
  intakeActivityNote,
  intakeDedupeKey,
  isAllowedOrigin,
  normalizeOrigin,
  sha256Hex,
  validateIntakePayload,
} from './domain'
export { submitIntake } from './submit'
export type {
  IntakeAccepted,
  IntakeChannel,
  IntakeForm,
  IntakePayload,
  IntakeRateLimiter,
  IntakeResult,
  IntakeStore,
  IntakeSubmission,
  IntakeSubmissionStatus,
  IntakeScheduleSeed,
  IntakeTurnstileVerifier,
  SubmitIntakeDeps,
} from './contracts'
export { formFieldsSchema, type FormField } from './form-fields'
export { visibleFormFields, checkedFormAnswers, zonedMinuteToUnix } from './form-answers'
export {
  createIntakeForm,
  getIntakeForm,
  listIntakeForms,
  patchIntakeForm,
  randomServerKey,
  rotateIntakeServerKey,
  updateIntakeForm,
  type IntakeFormSummary,
} from './admin'
export {
  fieldMapSchema,
  saveIntakeFieldMap,
  saveIntakeFormFields,
  saveIntakeFormFieldsBodySchema,
} from './admin-fields'
export type { IntakeAdminDeps, IntakeFormAdminRepository, IntakeFormRecord } from './admin-contracts'
export {
  createIntakeFormBodySchema,
  intakeFormPatchSchema,
  intakeFormSettingsSchema,
  type IntakeFormSettings,
} from './settings'
