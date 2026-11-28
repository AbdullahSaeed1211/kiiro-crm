import { getIntakeForm, saveIntakeFormFields } from '@ops/module-intake'
import { contractBody } from '../../../../../../server/api/contracts'
import { apiRoute } from '../../../../../../server/api/http'
import { intakeAdminDeps } from '@/server/intake-admin-deps'

export const dynamic = 'force-dynamic'

/** `intakeForms.saveFields` */
export const PUT = apiRoute<{ id: string }>(async ({ request, params, context }) => {
  const body = await contractBody(request, 'intakeForms.saveFields')
  if (!body.ok) return body
  const deps = await intakeAdminDeps(context, true)
  const saved = await saveIntakeFormFields(deps, { ...body.value, id: params.id })
  return saved.ok ? getIntakeForm(deps, { id: params.id }) : saved
})
