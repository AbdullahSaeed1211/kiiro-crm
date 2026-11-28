import { ok } from '@ops/kernel'
import { MAX_IMPORT_ROWS, parseCsv } from '@ops/platform'
import { z } from 'zod'
import type { WorkDeps, WorkResult } from '../ports/work'
import { fail, isManagerUp } from './input'
import { projectImporter, PROJECT_COLUMNS } from './import-projects'
import { lower, type Cells, type RowOutcome, type WorkImportLookups } from './import-resolve'
import { taskImporter, TASK_COLUMNS } from './import-tasks'

const WORK_IMPORT_TYPES = ['task', 'project'] as const
type WorkImportType = (typeof WORK_IMPORT_TYPES)[number]

const importSchema = z
  .object({
    type: z.enum(WORK_IMPORT_TYPES),
    csv: z.string().min(1).max(5_000_000),
    dryRun: z.boolean().optional(),
  })
  .strict()

/** The column names an import file may use for each work record type. */
export const WORK_IMPORT_COLUMNS: Readonly<Record<WorkImportType, readonly string[]>> = {
  task: TASK_COLUMNS,
  project: PROJECT_COLUMNS,
}

/** What an import did, or would do in a dry run. `row` counts from 1 at the first data row. */
export interface WorkImportReport {
  readonly total: number
  readonly created: number
  readonly skipped: number
  readonly errors: readonly { readonly row: number; readonly message: string }[]
  readonly ignoredColumns: readonly string[]
}

type RowImporter = (cells: Cells) => Promise<RowOutcome>

interface Table {
  readonly header: readonly string[]
  readonly dataRows: readonly (readonly string[])[]
}

function readTable(csv: string): WorkResult<Table> {
  let table: string[][]
  try {
    table = parseCsv(csv)
  } catch (error) {
    return fail('VALIDATION', error instanceof Error ? error.message : 'The file is not valid CSV')
  }
  const [header = [], ...dataRows] = table
  if (dataRows.length === 0) return fail('VALIDATION', 'The file has no rows below its header')
  if (dataRows.length > MAX_IMPORT_ROWS)
    return fail('VALIDATION', `An import takes at most ${String(MAX_IMPORT_ROWS)} rows; split the file`)
  return ok({ header, dataRows })
}

async function processRows(type: WorkImportType, table: Table, importRow: RowImporter): Promise<WorkImportReport> {
  const known = new Map(WORK_IMPORT_COLUMNS[type].map((name) => [lower(name), name]))
  const columns = table.header.map((header) => known.get(lower(header)))
  const ignoredColumns = table.header.filter((header, at) => columns[at] === undefined && header.trim() !== '')
  const errors: { row: number; message: string }[] = []
  let created = 0
  let skipped = 0
  for (const [index, values] of table.dataRows.entries()) {
    const cells = Object.fromEntries(
      columns.flatMap((column, at) => (column === undefined ? [] : [[column, values[at] ?? '']])),
    )
    const outcome = await importRow(cells)
    if (outcome === 'created') created += 1
    else if (outcome === 'skipped') skipped += 1
    else errors.push({ row: index + 1, message: outcome.error })
  }
  return { total: table.dataRows.length, created, skipped, errors, ignoredColumns }
}

async function rowImporter(
  deps: WorkDeps,
  lookups: WorkImportLookups,
  options: { readonly type: WorkImportType; readonly dryRun: boolean },
): Promise<WorkResult<RowImporter>> {
  if (options.type === 'task') return taskImporter(deps, lookups, options.dryRun)
  return ok(await projectImporter(deps, lookups, options.dryRun))
}

/**
 * Creates tasks or projects from CSV text, one row at a time through the same create commands the app uses. A name
 * that is unknown or matches several records is a row problem, never a guess. A task with the same title, project and
 * due date, or a project with the same name, is skipped. A dry run checks every row and saves nothing. Owners and
 * managers only.
 */
export async function importWorkRecords(
  deps: WorkDeps,
  lookups: WorkImportLookups,
  input: unknown,
): Promise<WorkResult<WorkImportReport>> {
  const parsed = importSchema.safeParse(input)
  if (!parsed.success) return fail('VALIDATION', parsed.error.issues[0]?.message ?? 'The import request is not valid')
  if (!isManagerUp(deps.actor)) return fail('FORBIDDEN', 'only owners and managers can import')
  const { type, csv, dryRun = false } = parsed.data
  const table = readTable(csv)
  if (!table.ok) return table
  const importer = await rowImporter(deps, lookups, { type, dryRun })
  return importer.ok ? ok(await processRows(type, table.value, importer.value)) : importer
}
