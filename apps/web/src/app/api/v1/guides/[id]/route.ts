import { archiveGuide, getGuide, updateGuide } from '@ops/module-work'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { guideDeps } from '@/server/guides'

export const dynamic = 'force-dynamic'

/** `guides.get` */
export const GET = apiRoute<{ id: string }>(async ({ params, context }) => getGuide(guideDeps(context), params.id))

/** `guides.update` */
export const PATCH = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'guides.update')
  return body.ok ? updateGuide(guideDeps(context), { ...body.value, guideId: params.id }) : body
})

/** `guides.archive` */
export const DELETE = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const raw = new URL(request.url).searchParams.get('expectedUpdatedAt')
  const version = raw === null || raw === '' ? {} : { expectedUpdatedAt: Number(raw) }
  return archiveGuide(guideDeps(context), { guideId: params.id, ...version })
})
