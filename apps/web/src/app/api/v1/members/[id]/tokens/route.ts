import { listMemberTokens } from '@ops/module-identity'
import { contractBody } from '@/server/api/contracts'
import { apiRoute } from '@/server/api/http'
import { memberTokenDeps, mintTokenForMember } from '@/server/auth/agent-api'

export const dynamic = 'force-dynamic'

/** `members.tokens.list` */
export const GET = apiRoute<{ id: string }>(async ({ params, context }) =>
  listMemberTokens(await memberTokenDeps(context), { memberId: params.id }),
)

/** `members.tokens.create` */
export const POST = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'members.tokens.create')
  return body.ok ? mintTokenForMember(context, params.id, body.value) : body
}, 201)
