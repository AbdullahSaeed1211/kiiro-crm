import { matchGuidesForTask } from '@ops/module-work'
import { apiRoute } from '@/server/api/http'
import { guideDeps } from '@/server/guides'

export const dynamic = 'force-dynamic'

/** `guides.match` */
export const GET = apiRoute(async ({ request, context }) =>
  matchGuidesForTask(guideDeps(context), Object.fromEntries(new URL(request.url).searchParams)),
)
