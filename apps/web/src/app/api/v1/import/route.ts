import { contractBody } from '../../../../server/api/contracts'
import { apiRoute } from '../../../../server/api/http'
import { importWorkCsv } from '../../../../server/work/import'

export const dynamic = 'force-dynamic'

/** `import.run` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'import.run')
  if (!body.ok) return body
  const { recordType, ...rest } = body.value
  return importWorkCsv(context, { type: recordType, ...rest })
})
