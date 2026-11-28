import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { createAgentMember } from '@/server/auth/agent-api'

export const dynamic = 'force-dynamic'

/** `members.agent.create` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'members.agent.create')
  return body.ok ? createAgentMember(context, body.value) : body
}, 201)
