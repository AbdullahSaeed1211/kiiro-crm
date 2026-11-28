import { z } from 'zod'

const INTAKE_KEY_PATTERN = /^[a-z0-9-]{2,60}$/
const INTAKE_ALIAS_PATTERN = /^[a-z0-9][a-z0-9+._-]{1,63}$/

const NAME_KEY_MESSAGE = 'Name and a lowercase URL-safe key are required.'
const SUCCESS_MESSAGE = 'A success message of 1–500 characters is required.'
const ROUTING_MESSAGE = 'Routing selections are invalid.'

const trimmedText = (message: string) => z.string({ error: message }).trim().min(1, message)

const idList = z
  .array(z.string(), { error: ROUTING_MESSAGE })
  .transform((items) => [...new Set(items.map((item) => item.trim()).filter((item) => item !== ''))])

const flexibleBoolean = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .transform((value) => value === undefined || value === true || value === 'true')

function parsedOrigin(origin: string): string | undefined {
  try {
    const url = new URL(origin)
    const exact = (url.protocol === 'http:' || url.protocol === 'https:') && url.pathname === '/'
    return exact && url.search === '' && url.hash === '' ? url.origin : undefined
  } catch {
    return undefined
  }
}

const originList = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .transform((value, ctx) => {
    const items = Array.isArray(value) ? value : (value ?? '').split(/[\n,]+/)
    const origins: string[] = []
    for (const item of new Set(items.map((entry) => entry.trim()).filter(Boolean))) {
      const origin = parsedOrigin(item)
      if (origin === undefined) {
        ctx.addIssue({ code: 'custom', message: `Allowed origin is invalid: ${item}` })
        return z.NEVER
      }
      if (!origins.includes(origin)) origins.push(origin)
    }
    return origins
  })

function isHttpUrl(text: string): boolean {
  try {
    const { protocol } = new URL(text)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

const redirectUrl = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    const text = value?.trim() ?? ''
    if (text === '') return null
    if (isHttpUrl(text)) return text
    ctx.addIssue({ code: 'custom', message: 'Redirect URL must be an absolute http(s) URL.' })
    return z.NEVER
  })

const emailAlias = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    const text = value?.trim().toLowerCase() ?? ''
    if (text === '') return null
    if (INTAKE_ALIAS_PATTERN.test(text)) return text
    ctx.addIssue({ code: 'custom', message: 'Email alias must be 2–64 lowercase URL-safe characters.' })
    return z.NEVER
  })

/** A person or source id; empty clears it, and text that is only blanks leaves the stored value alone. */
const optionalId = z
  .string()
  .nullish()
  .transform((value) => (value === null || value === undefined || value === '' ? null : value.trim() || undefined))

const key = trimmedText(NAME_KEY_MESSAGE).toLowerCase().regex(INTAKE_KEY_PATTERN, NAME_KEY_MESSAGE)

const settingsShape = {
  name: trimmedText(NAME_KEY_MESSAGE).max(120, NAME_KEY_MESSAGE),
  key,
  allowedOrigins: originList,
  successMessage: trimmedText(SUCCESS_MESSAGE).max(500, SUCCESS_MESSAGE),
  redirectUrl,
  emailAlias,
  defaultAssigneeIds: idList,
  notifyUserIds: idList,
  notifyGroupIds: idList,
  active: flexibleBoolean,
  requireTurnstile: flexibleBoolean,
  defaultOwnerId: optionalId,
  defaultSourceId: optionalId,
}

const objectOrEmpty = (input: unknown): unknown => (typeof input === 'object' && input !== null ? input : {})

/** The settings the editor and the API send for one intake form; every rule the editor enforces lives here. */
export const intakeFormSettingsSchema = z.preprocess(objectOrEmpty, z.object(settingsShape))

/** The same rules for a partial change; the use case overlays it on the stored form and validates the whole. */
export const intakeFormPatchSchema = z.object(settingsShape).partial()

/** A new form: its name and its URL key. */
export const createIntakeFormBodySchema = z.object({ name: trimmedText(NAME_KEY_MESSAGE), key })
export const createIntakeFormSchema = z.preprocess(objectOrEmpty, createIntakeFormBodySchema)

export type IntakeFormSettings = z.output<typeof intakeFormSettingsSchema>
