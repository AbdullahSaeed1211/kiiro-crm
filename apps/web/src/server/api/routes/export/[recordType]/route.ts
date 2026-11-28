import { isManagerUp } from '@ops/platform'
import { findProductContext, type ProductContext } from '../../../../auth/context'
import { exportCsv } from '../../../../crm/export'
import { exportProjectsCsv, exportTasksCsv } from '../../../../work/export'
import { failure } from '../../../respond'
import { recordAuditEvent } from '../../../../audit/record'

const EXPORTERS: Readonly<Record<string, (context: ProductContext) => Promise<string>>> = {
  organizations: (context) => exportCsv(context, 'organization'),
  contacts: (context) => exportCsv(context, 'contact'),
  leads: (context) => exportCsv(context, 'lead'),
  deals: (context) => exportCsv(context, 'deal'),
  tasks: exportTasksCsv,
  projects: exportProjectsCsv,
}

/** `GET /api/v1/export/<organizations|contacts|leads|deals|tasks|projects>`: a CSV of every unarchived record the signed-in owner or manager can read. */
export async function GET(_request: Request, route: { params: Promise<{ recordType: string }> }): Promise<Response> {
  const context = await findProductContext()
  if (context === null) return failure('UNAUTHORIZED', 'Sign in to export.')
  if (!isManagerUp(context.actor)) return failure('FORBIDDEN', 'Only owners and managers can export.')
  const { recordType } = await route.params
  const exporter = Object.hasOwn(EXPORTERS, recordType) ? EXPORTERS[recordType] : undefined
  if (exporter === undefined) return failure('NOT_FOUND', 'Unknown record type.')
  const csv = await exporter(context)
  await recordAuditEvent(context, { verb: 'export.downloaded', summary: recordType })
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${recordType}-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
