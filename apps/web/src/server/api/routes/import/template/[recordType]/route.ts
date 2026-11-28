import { CORE_COLUMNS } from '@ops/module-crm'
import { WORK_IMPORT_COLUMNS } from '@ops/module-work'
import { notFound } from 'next/navigation'
import { findProductContext } from '../../../../../auth/context'
import { failure } from '../../../../respond'

const CORE_FIELDS: Readonly<Record<string, readonly string[]>> = { ...CORE_COLUMNS, ...WORK_IMPORT_COLUMNS }

function csvCell(value: string): string {
  return /[",\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export async function GET(
  _request: Request,
  { params }: Readonly<{ params: Promise<{ recordType: string }> }>,
): Promise<Response> {
  const recordType = (await params).recordType
  if (!Object.hasOwn(CORE_FIELDS, recordType)) return notFound()
  const core = CORE_FIELDS[recordType]
  const context = await findProductContext()
  if (context === null) return failure('UNAUTHORIZED', 'Unauthorized')
  if (!['owner', 'manager'].includes(context.actor.role)) return failure('FORBIDDEN', 'Forbidden')
  const { payload, req } = context
  // Task and project imports read no custom field columns.
  const custom = Object.hasOwn(WORK_IMPORT_COLUMNS, recordType)
    ? { docs: [] }
    : await payload.find({
        collection: 'fieldDefinitions',
        where: { recordType: { equals: recordType } },
        sort: 'position',
        pagination: false,
        depth: 0,
        req,
      })
  const customKeys = custom.docs.flatMap((field) =>
    typeof field.key === 'string' && field.key.trim() !== '' ? [field.key] : [],
  )
  const headers = [...core, ...customKeys.filter((key) => !core.includes(key))]
  const body = `${headers.map(csvCell).join(',')}\n`
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${recordType}-import-template.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
