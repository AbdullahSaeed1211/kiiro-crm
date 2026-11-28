import { listPlaybooks, replacePlaybooks } from '@ops/module-work'
import { revalidatePath } from 'next/cache'
import { contractBody } from '../../../../server/api/contracts'
import { apiRoute } from '../../../../server/api/http'
import { playbookDeps } from '../../../../server/settings/playbooks'

export const dynamic = 'force-dynamic'

/** `playbooks.list` */
export const GET = apiRoute(({ context }) => listPlaybooks(playbookDeps(context)))

/** `playbooks.replace` */
export const PUT = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'playbooks.replace')
  if (!body.ok) return body
  const saved = await replacePlaybooks(playbookDeps(context), body.value)
  if (saved.ok) revalidatePath('/settings/playbooks')
  return saved
})
