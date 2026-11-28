import { z } from 'zod'

/** Body of `import.run`: the CSV text itself, up to 5 MB and 500 rows. */
const importBody = z.strictObject({
  recordType: z.enum(['task', 'project']),
  csv: z.string().min(1).max(5_000_000),
  dryRun: z.boolean().optional(),
})

export const IMPORT_CONTRACTS = {
  'import.run': {
    method: 'POST',
    path: '/api/v1/import',
    summary:
      'Import tasks or projects from CSV text (owners and managers). With dryRun: true nothing is saved and every row problem is reported. Returns { total, created, skipped, errors: { row, message }[], ignoredColumns }.',
    body: importBody,
    success: 200,
  },
} as const
