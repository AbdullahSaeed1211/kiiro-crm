import type { Id } from '@ops/kernel'

export type Cells = Readonly<Record<string, string>>
export type Part<T> = { readonly value: T } | { readonly error: string }
export type RowOutcome = 'created' | 'skipped' | { readonly error: string }

/** A workspace member an import file may name. */
export interface ImportPerson {
  readonly id: Id
  readonly name: string
  readonly email: string
  readonly active: boolean
}

/** What the import needs to know about the workspace beyond work records: its people and its organizations. */
export interface WorkImportLookups {
  readonly people: readonly ImportPerson[]
  readonly organizations: readonly { readonly id: Id; readonly name: string }[]
}

/** A name in the form names are compared in: trimmed, lower case. */
export const lower = (value: string): string => value.trim().toLowerCase()

/** A trimmed cell, or undefined when it is blank. */
export function cell(cells: Cells, key: string): string | undefined {
  const value = (cells[key] ?? '').trim()
  return value === '' ? undefined : value
}

/** Resolves a cell only when it is filled in; a blank cell resolves to nothing. */
export function optionally<T>(value: string | undefined, resolve: (value: string) => Part<T>): Part<T | undefined> {
  return value === undefined ? { value: undefined } : resolve(value)
}

/** The one record with this name, any letter case; no match or several matches is a problem, never a guess. */
export function oneByName<T extends { readonly name: string }>(
  records: readonly T[],
  name: string,
  kind: string,
): Part<T> {
  const matches = records.filter((record) => lower(record.name) === lower(name))
  const [first] = matches
  if (first === undefined) return { error: `${kind} "${name}" does not exist` }
  if (matches.length > 1)
    return { error: `${kind} "${name}" matches ${String(matches.length)} records; make the name unique` }
  return { value: first }
}

/** The active member with this email address (when the cell holds an "@") or name; several people of one name are a problem. */
export function personId(people: readonly ImportPerson[], value: string, role: string): Part<Id> {
  const byEmail = value.includes('@')
  const matches = people.filter((person) => lower(byEmail ? person.email : person.name) === lower(value))
  const [first] = matches
  if (first === undefined) return { error: `${role} "${value}" does not exist` }
  if (matches.length > 1)
    return { error: `${role} "${value}" matches ${String(matches.length)} people; use an email address` }
  return first.active ? { value: first.id } : { error: `${role} "${value}" is not an active member` }
}

/** A calendar date written YYYY-MM-DD as 00:00 UTC of that day, the form due dates are stored in. */
export function dayCell(cells: Cells, key: string): Part<number | undefined> {
  const raw = cell(cells, key)
  if (raw === undefined) return { value: undefined }
  const parsed = /^\d{4}-\d{2}-\d{2}$/u.test(raw) ? Date.parse(`${raw}T00:00:00.000Z`) : Number.NaN
  const real = !Number.isNaN(parsed) && new Date(parsed).toISOString().startsWith(raw)
  return real ? { value: parsed } : { error: `${key} "${raw}" must be a date written YYYY-MM-DD, such as 2026-10-31` }
}

/** The first problem of a failed schema check, led by the field it concerns. */
export function firstIssue(error: {
  readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[]
}): string {
  const issue = error.issues[0]
  const field = issue?.path.map(String).join('.') ?? ''
  const message = issue?.message ?? 'The row is not valid'
  return field === '' ? message : `${field}: ${message}`
}
