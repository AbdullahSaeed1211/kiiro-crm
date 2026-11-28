import { createGuide, listGuides } from '@ops/module-work'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { guideDeps } from '@/server/guides'

export const dynamic = 'force-dynamic'

/** `guides.list` */
export const GET = apiRoute(async ({ request, context }) =>
  listGuides(guideDeps(context), Object.fromEntries(new URL(request.url).searchParams)),
)

/** `guides.create` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'guides.create')
  return body.ok ? createGuide(guideDeps(context), body.value) : body
}, 201)
