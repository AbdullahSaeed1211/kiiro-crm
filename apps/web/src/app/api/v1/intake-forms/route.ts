import { createIntakeForm, listIntakeForms } from '@ops/module-intake'
import { contractBody } from '../../../../server/api/contracts'
import { apiRoute } from '../../../../server/api/http'
import { intakeAdminDeps } from '@/server/intake-admin-deps'

export const dynamic = 'force-dynamic'

/** `intakeForms.list` */
export const GET = apiRoute(async ({ context }) => listIntakeForms(await intakeAdminDeps(context)))

/** `intakeForms.create` */
export const POST = apiRoute(async ({ request, context }) => {
  const body = await contractBody(request, 'intakeForms.create')
  return body.ok ? createIntakeForm(await intakeAdminDeps(context), body.value) : body
}, 201)
