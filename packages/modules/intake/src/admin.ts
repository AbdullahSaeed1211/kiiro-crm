import { domainError, err, invalidInput, ok, type Result } from '@ops/kernel'
import type { z } from 'zod'
import type { IntakeAdminDeps, IntakeFormRecord } from './admin-contracts'
import { sha256Hex } from './domain'
import {
  createIntakeFormSchema,
  type IntakeFormSettings,
  intakeFormPatchSchema,
  intakeFormSettingsSchema,
} from './settings'

const FORBIDDEN_MESSAGE = 'You do not have permission to perform this action.'
const ID_MESSAGE = 'Intake form id is required.'
const NOT_FOUND_MESSAGE = 'Intake form not found.'

/** The fields a list shows; questions and mapping come with one form. */
export type IntakeFormSummary = Omit<IntakeFormRecord, 'formFields' | 'fieldMap'> & { readonly questionCount: number }

/** The failure for an id no form has. */
export const notFound = () => err(domainError('NOT_FOUND', NOT_FOUND_MESSAGE))
/** Only owners and managers administer intake forms. */
export const mayManageIntake = (deps: IntakeAdminDeps): boolean =>
  deps.actor.role === 'owner' || deps.actor.role === 'manager'
/** The failure for a caller who may not administer intake forms. */
export const forbidden = () => err(domainError('FORBIDDEN', FORBIDDEN_MESSAGE))

/** Parses with a schema; the first problem is the message and every problem names its field. */
function parseWith<S extends z.ZodType>(schema: S, input: unknown, fallback: string): Result<z.output<S>> {
  const parsed = schema.safeParse(input)
  if (parsed.success) return ok(parsed.data)
  return err(invalidInput(parsed.error.issues[0]?.message ?? fallback, parsed.error.issues))
}

/** The id a command targets: a non-blank string. */
export function formIdOf(input: unknown): string | undefined {
  const id: unknown = typeof input === 'object' && input !== null ? Reflect.get(input, 'id') : undefined
  return typeof id === 'string' && id.trim() !== '' ? id.trim() : undefined
}

const summaryOf = (form: IntakeFormRecord): IntakeFormSummary => ({
  id: form.id,
  key: form.key,
  name: form.name,
  active: form.active,
  requireTurnstile: form.requireTurnstile,
  allowedOrigins: form.allowedOrigins,
  ...(form.defaultOwnerId === undefined ? {} : { defaultOwnerId: form.defaultOwnerId }),
  defaultAssigneeIds: form.defaultAssigneeIds,
  ...(form.defaultSourceId === undefined ? {} : { defaultSourceId: form.defaultSourceId }),
  notifyUserIds: form.notifyUserIds,
  notifyGroupIds: form.notifyGroupIds,
  successMessage: form.successMessage,
  redirectUrl: form.redirectUrl,
  emailAlias: form.emailAlias,
  serverKeyCount: form.serverKeyCount,
  updatedAt: form.updatedAt,
  questionCount: form.formFields.length,
})

/** Lists the forms with their settings; the server keys are never part of a record. */
export async function listIntakeForms(deps: IntakeAdminDeps): Promise<Result<readonly IntakeFormSummary[]>> {
  if (!mayManageIntake(deps)) return forbidden()
  return ok((await deps.repo.list()).map(summaryOf))
}

/** One form with its questions and field mapping. */
export async function getIntakeForm(deps: IntakeAdminDeps, input: unknown): Promise<Result<IntakeFormRecord>> {
  if (!mayManageIntake(deps)) return forbidden()
  const id = formIdOf(input)
  if (id === undefined) return err(domainError('VALIDATION', ID_MESSAGE))
  const form = await deps.repo.get(id)
  return form === undefined ? notFound() : ok(form)
}

/** A conflict when another form already uses the key; the URL key is unique across forms. */
async function keyTaken(deps: IntakeAdminDeps, key: string, selfId?: string) {
  const other = await deps.repo.findByKey(key)
  if (other === undefined || other.id === selfId) return undefined
  return err(domainError('CONFLICT', 'Another intake form already uses this key.'))
}

async function saveSettings(
  deps: IntakeAdminDeps,
  id: string,
  settings: IntakeFormSettings,
): Promise<Result<undefined>> {
  const taken = await keyTaken(deps, settings.key, id)
  return taken ?? deps.repo.update(id, settings)
}

/** Creates an active lead form with the default answer mapping, a required Turnstile check and no server key. */
export async function createIntakeForm(deps: IntakeAdminDeps, input: unknown): Promise<Result<IntakeFormRecord>> {
  if (!mayManageIntake(deps)) return forbidden()
  const parsed = parseWith(createIntakeFormSchema, input, 'Name and a lowercase URL-safe key are required.')
  if (!parsed.ok) return parsed
  const taken = await keyTaken(deps, parsed.value.key)
  return taken ?? deps.repo.create(parsed.value)
}

/** Saves all of a form's settings; the key, name and success message are required. */
export async function updateIntakeForm(deps: IntakeAdminDeps, input: unknown): Promise<Result<undefined>> {
  if (!mayManageIntake(deps)) return forbidden()
  const id = formIdOf(input)
  if (id === undefined) return err(domainError('VALIDATION', ID_MESSAGE))
  const parsed = parseWith(intakeFormSettingsSchema, input, 'The settings are invalid.')
  return parsed.ok ? saveSettings(deps, id, parsed.value) : parsed
}

const settingsOf = (form: IntakeFormRecord): Record<string, unknown> => ({
  name: form.name,
  key: form.key,
  active: form.active,
  allowedOrigins: form.allowedOrigins,
  requireTurnstile: form.requireTurnstile,
  defaultOwnerId: form.defaultOwnerId ?? null,
  defaultAssigneeIds: form.defaultAssigneeIds,
  defaultSourceId: form.defaultSourceId ?? null,
  notifyUserIds: form.notifyUserIds,
  notifyGroupIds: form.notifyGroupIds,
  successMessage: form.successMessage,
  redirectUrl: form.redirectUrl,
  emailAlias: form.emailAlias,
})

/** Changes some settings: the given ones overlay the stored form, then every settings rule is checked. */
export async function patchIntakeForm(deps: IntakeAdminDeps, input: unknown): Promise<Result<IntakeFormRecord>> {
  if (!mayManageIntake(deps)) return forbidden()
  const id = formIdOf(input)
  if (id === undefined) return err(domainError('VALIDATION', ID_MESSAGE))
  const patch = parseWith(intakeFormPatchSchema, input, 'The settings are invalid.')
  if (!patch.ok) return patch
  const current = await deps.repo.get(id)
  if (current === undefined) return notFound()
  const merged = parseWith(intakeFormSettingsSchema, { ...settingsOf(current), ...definedOnly(patch.value) }, 'x')
  if (!merged.ok) return merged
  const saved = await saveSettings(deps, id, merged.value)
  if (!saved.ok) return saved
  return getIntakeForm(deps, { id })
}

const definedOnly = (patch: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined))

/** Adds a new hashed server credential and returns the plaintext exactly once; earlier keys keep working. */
export async function rotateIntakeServerKey(
  deps: IntakeAdminDeps,
  input: unknown,
): Promise<Result<{ serverKey: string }>> {
  if (!mayManageIntake(deps)) return forbidden()
  const id = formIdOf(input)
  if (id === undefined) return err(domainError('VALIDATION', ID_MESSAGE))
  const serverKey = deps.newServerKey()
  const added = await deps.repo.addServerKeyHash(id, await sha256Hex(serverKey))
  return added.ok ? ok({ serverKey }) : added
}

/** A fresh high-entropy server key; only its SHA-256 is stored. */
export function randomServerKey(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return `intake_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}
