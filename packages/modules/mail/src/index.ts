/** Public API of @ops/module-mail. */
export { recordAddressLocal, receiveInboundEmail, releaseQuarantined, sendSystemEmail } from './domain'
export {
  decideSend,
  rejectSendSchema,
  type ApprovalStore,
  type DecideSendDeps,
  type DecisionRecord,
  type DecisionWrite,
  type SendDecision,
} from './approval'
export { parseEmail } from './parser'
export { createRecordAddressing, resolveInboundDestination } from './addressing'
export { logExternalEmail, type LogEmailDeps, type RecordAccessLevel } from './log-email'
export { logEmailSchema } from './log-email'
export { escapeHtml, renderTemplate } from './templates'
export { emailTemplatesSchema, fillTemplate, type EmailTemplate } from './saved-templates'
export type {
  EmailMessage,
  InboundDestination,
  InboundIntakePort,
  MailRecordRef,
  MailStore,
  ParsedAttachment,
  ParsedEmail,
  ReceiveInboundDeps,
  ReceiveInboundResult,
  RecordAddressing,
  RecordAddressingOptions,
  RenderedEmail,
  SystemEmailInput,
  TemplateName,
  MailTransport,
  MailTransportMessage,
} from './contracts'
