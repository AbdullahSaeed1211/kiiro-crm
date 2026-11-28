import { restoreGuide } from '@ops/module-work'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { guideDeps } from '@/server/guides'

export const dynamic = 'force-dynamic'

/** `guides.restore` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'guides.restore')
  return body.ok ? restoreGuide(guideDeps(context), { ...body.value, guideId: params.id }) : body
})
