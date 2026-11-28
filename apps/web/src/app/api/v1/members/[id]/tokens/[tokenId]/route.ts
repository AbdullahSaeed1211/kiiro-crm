import { apiRoute } from '@/server/api/http'
import { revokeTokenForMember } from '@/server/auth/agent-api'

export const dynamic = 'force-dynamic'

/** `members.tokens.revoke` */
export const DELETE = apiRoute<{ id: string; tokenId: string }>(({ params, context }) =>
  revokeTokenForMember(context, params.id, params.tokenId),
)
