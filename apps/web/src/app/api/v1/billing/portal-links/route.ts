import { ok } from '@ops/kernel'
import { issuePortalLink, listPortalLinks, portalLinkSummary } from '@ops/module-billing'
import { revalidatePath } from 'next/cache'
import { portalUrl } from '../../../../../server/auth/invitation-url'
import { portalStaffDeps } from '../../../../../server/billing/portal-deps'
import { contractBody } from '../../../../../server/api/contracts'
import { apiRoute } from '../../../../../server/api/http'
import { systemClock } from '@ops/kernel'

export const dynamic = 'force-dynamic'

/** `billing.portalLinks`: the links sent for one company; never a token or its hash. */
export const GET = apiRoute(async ({ request, context }) =>
  listPortalLinks(await portalStaffDeps(context), {
    organizationId: new URL(request.url).searchParams.get('organizationId') ?? '',
  }),
)

/** `billing.portalIssue`: no email is sent; the address is returned once, in this response only. */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'billing.portalIssue')
  if (!body.ok) return body
  const issued = await issuePortalLink(await portalStaffDeps(context), body.value)
  if (!issued.ok) return issued
  revalidatePath(`/organizations/${issued.value.link.organizationId}`)
  return ok({ link: portalLinkSummary(issued.value.link, systemClock.now()), url: portalUrl(issued.value.token) })
}, 201)
