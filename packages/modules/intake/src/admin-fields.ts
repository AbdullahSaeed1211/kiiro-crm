import { domainError, err, invalidInput, ok, type Result } from '@ops/kernel'
import { z } from 'zod'
import type { IntakeAdminDeps } from './admin-contracts'
import { forbidden, formIdOf, mayManageIntake, notFound } from './admin'
import { formFieldSchema, formFieldsSchema, type FormField } from './form-fields'

const ANSWER_NAME = /^[A-Za-z0-9_-]{1,60}$/u
const MAX_MAPPINGS = 60
const TARGET = z.string().trim().min(1).max(80)
const ID_MESSAGE = 'Intake form id is required.'

/** Where each named answer goes: a lead field, `custom:<key>` or `ignore`. */
export const fieldMapSchema = z.record(z.string(), z.string())

/** A question as the API takes it: the stored question plus the lead field its answer fills. */
const targetedQuestionSchema = formFieldSchema.extend({ target: TARGET })

/** The API body for saving a form's questions and, optionally, its whole field mapping. */
export const saveIntakeFormFieldsBodySchema = z.object({
  fields: z.array(targetedQuestionSchema).max(20),
  fieldMap: fieldMapSchema.optional(),
})

const hostedFormSchema = z.looseObject({
  id: z.string().trim().min(1),
  fields: z.array(z.looseObject({ target: TARGET })),
  fieldMap: z.unknown().optional(),
})

/** A question without its target: the target belongs to the field map, not to the stored question. */
const withoutTarget = (field: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(field).filter(([name]) => name !== 'target'))

function entryProblem(name: string, target: unknown, allowed: ReadonlySet<string>): string | undefined {
  if (!ANSWER_NAME.test(name)) return `Answer name "${name}" may use letters, digits, - and _ only.`
  if (typeof target !== 'string' || !allowed.has(target)) return `Choose where the "${name}" answer goes.`
  return undefined
}

function parseFieldMap(value: unknown, allowed: ReadonlySet<string>): Result<Record<string, string>> {
  const failure = (message: string) => err(domainError('VALIDATION', message))
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return failure('Send the field map as an object.')
  const entries = Object.entries(value)
  if (entries.length > MAX_MAPPINGS) return failure(`Map at most ${String(MAX_MAPPINGS)} answers.`)
  const problem = entries
    .map(([name, target]) => entryProblem(name, target, allowed))
    .find((item) => item !== undefined)
  if (problem !== undefined) return failure(problem)
  return ok(Object.fromEntries(entries.map(([name, target]) => [name, String(target)])))
}

const unknownTarget = (fields: readonly { readonly target: string }[], allowed: ReadonlySet<string>) =>
  fields.find((field) => !allowed.has(field.target))

/** Saves which lead field (built-in or custom) each named form answer fills. */
export async function saveIntakeFieldMap(deps: IntakeAdminDeps, input: unknown): Promise<Result<undefined>> {
  if (!mayManageIntake(deps)) return forbidden()
  const id = formIdOf(input)
  if (id === undefined) return err(domainError('VALIDATION', ID_MESSAGE))
  const fieldMap: unknown = typeof input === 'object' && input !== null ? Reflect.get(input, 'fieldMap') : undefined
  const parsed = parseFieldMap(fieldMap, deps.allowedTargets ?? new Set())
  if (!parsed.ok) return parsed
  return deps.repo.saveFieldMap(id, parsed.value)
}

interface FieldsPlan {
  readonly id: string
  readonly questions: readonly FormField[]
  readonly targets: Readonly<Record<string, string>>
  readonly given: Readonly<Record<string, string>> | undefined
}

function checkedTargets(
  fields: readonly { readonly target: string }[],
  map: unknown,
  allowed: ReadonlySet<string> | undefined,
): Result<Record<string, string> | undefined> {
  const stray = allowed === undefined ? undefined : unknownTarget(fields, allowed)
  if (stray !== undefined) return err(domainError('VALIDATION', `Choose where the "${stray.target}" answer goes.`))
  if (map === undefined) return ok(undefined)
  return parseFieldMap(map, allowed ?? new Set())
}

function planFields(deps: IntakeAdminDeps, input: unknown): Result<FieldsPlan> {
  const head = hostedFormSchema.safeParse(input)
  if (!head.success) return err(domainError('VALIDATION', 'Choose where each question is saved.'))
  const questions = formFieldsSchema.safeParse(head.data.fields.map(withoutTarget))
  if (!questions.success)
    return err(invalidInput('Give each question a label and its own short key.', questions.error.issues))
  const given = checkedTargets(head.data.fields, head.data.fieldMap, deps.allowedTargets)
  if (!given.ok) return given
  const targets = Object.fromEntries(
    head.data.fields.map((field, index) => [questions.data[index]?.key ?? '', field.target]),
  )
  return ok({ id: head.data.id, questions: questions.data, targets, given: given.value })
}

/**
 * Saves the questions a hosted form shows and where each answer goes: the questions are stored as they are, and each
 * question's target is merged into the form's field map (or into the given whole map) so the answers land on the lead.
 */
export async function saveIntakeFormFields(deps: IntakeAdminDeps, input: unknown): Promise<Result<undefined>> {
  if (!mayManageIntake(deps)) return forbidden()
  const plan = planFields(deps, input)
  if (!plan.ok) return plan
  const { id, questions, targets, given } = plan.value
  const form = await deps.repo.get(id)
  if (form === undefined) return notFound()
  return deps.repo.saveFields(id, { formFields: questions, fieldMap: { ...(given ?? form.fieldMap), ...targets } })
}
