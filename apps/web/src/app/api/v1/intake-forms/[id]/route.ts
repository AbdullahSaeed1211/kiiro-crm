import { getIntakeForm, patchIntakeForm } from '@ops/module-intake'
import { contractBody } from '../../../../../server/api/contracts'
import { apiRoute } from '../../../../../server/api/http'
import { intakeAdminDeps } from '@/server/intake-admin-deps'

export const dynamic = 'force-dynamic'

/** `intakeForms.get` */
export const GET = apiRoute<{ id: string }>(async ({ params, context }) =>
  getIntakeForm(await intakeAdminDeps(context), { id: params.id }),
)

/** `intakeForms.update` */
export const PATCH = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'intakeForms.update')
  return body.ok ? patchIntakeForm(await intakeAdminDeps(context), { ...body.value, id: params.id }) : body
})
