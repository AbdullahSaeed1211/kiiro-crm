import { taskQueue } from '@ops/module-work'
import { apiRoute } from '../../../../../server/api/http'
import { workCommandDeps } from '@/server/container'

export const dynamic = 'force-dynamic'

/** `tasks.queue` */
export const GET = apiRoute(async ({ request, context }) =>
  taskQueue(await workCommandDeps(context), Object.fromEntries(new URL(request.url).searchParams)),
)
