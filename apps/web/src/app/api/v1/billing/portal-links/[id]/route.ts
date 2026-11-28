import { ok, systemClock } from '@ops/kernel'
import { portalLinkSummary, revokePortalLink } from '@ops/module-billing'
import { revalidatePath } from 'next/cache'
import { portalStaffDeps } from '../../../../../../server/billing/portal-deps'
import { apiRoute } from '../../../../../../server/api/http'

export const dynamic = 'force-dynamic'

/** `billing.portalRevoke`: stops the link from working; revoking a revoked link succeeds. */
export const DELETE = apiRoute<{ id: string }>(async ({ params, context }) => {
  const revoked = await revokePortalLink(await portalStaffDeps(context), { id: params.id })
  if (!revoked.ok) return revoked
  revalidatePath(`/organizations/${revoked.value.organizationId}`)
  return ok(portalLinkSummary(revoked.value, systemClock.now()))
})
