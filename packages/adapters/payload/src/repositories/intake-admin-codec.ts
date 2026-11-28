import { formFieldsSchema, type IntakeFormRecord, type IntakeFormSettings } from '@ops/module-intake'
import { fieldOf, idOf, msOf, textOf, type Doc } from './documents'

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

function stringMap(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

function relationId(value: unknown): string | undefined {
  if (typeof value === 'object' && value !== null) return idOf(Reflect.get(value, 'id'))
  return idOf(value)
}

const relationIds = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => relationId(item) ?? [])

function routing(doc: Doc) {
  const ownerId = relationId(fieldOf(doc, 'defaultOwner'))
  const sourceId = relationId(fieldOf(doc, 'defaultSource'))
  return {
    ...(ownerId === undefined ? {} : { defaultOwnerId: ownerId }),
    defaultAssigneeIds: relationIds(fieldOf(doc, 'defaultAssignees')),
    ...(sourceId === undefined ? {} : { defaultSourceId: sourceId }),
    notifyUserIds: relationIds(fieldOf(doc, 'notifyUsers')),
    notifyGroupIds: relationIds(fieldOf(doc, 'notifyGroups')),
  }
}

const texts = (doc: Doc) => ({
  successMessage: textOf(doc, 'successMessage') ?? '',
  redirectUrl: textOf(doc, 'redirectUrl') ?? '',
  emailAlias: textOf(doc, 'emailAlias') ?? '',
})

/** A stored intake form as managers see it: relationships as ids, server key hashes reduced to a count. */
export function toIntakeFormRecord(doc: Doc): IntakeFormRecord {
  const questions = formFieldsSchema.safeParse(fieldOf(doc, 'formFields') ?? [])
  return {
    id: String(idOf(fieldOf(doc, 'id')) ?? ''),
    key: textOf(doc, 'key') ?? '',
    name: textOf(doc, 'name') ?? '',
    active: fieldOf(doc, 'active') === true,
    requireTurnstile: fieldOf(doc, 'requireTurnstile') !== false,
    allowedOrigins: stringList(fieldOf(doc, 'allowedOrigins')),
    ...routing(doc),
    ...texts(doc),
    serverKeyCount: stringList(fieldOf(doc, 'serverKeyHashes')).length,
    formFields: questions.success ? questions.data : [],
    fieldMap: stringMap(fieldOf(doc, 'fieldMap')),
    updatedAt: msOf(fieldOf(doc, 'updatedAt')) ?? 0,
  }
}

/** The stored names for validated settings; owner and source stay out when the settings leave them unchanged. */
export function toIntakeFormData(settings: IntakeFormSettings): Record<string, unknown> {
  return {
    name: settings.name,
    key: settings.key,
    active: settings.active,
    allowedOrigins: settings.allowedOrigins,
    requireTurnstile: settings.requireTurnstile,
    defaultOwner: settings.defaultOwnerId,
    defaultAssignees: settings.defaultAssigneeIds,
    defaultSource: settings.defaultSourceId,
    notifyUsers: settings.notifyUserIds,
    notifyGroups: settings.notifyGroupIds,
    successMessage: settings.successMessage,
    redirectUrl: settings.redirectUrl,
    emailAlias: settings.emailAlias,
  }
}

export { stringList as storedStringList }
