import { rotateIntakeServerKey } from '@ops/module-intake'
import { apiRoute } from '../../../../../../server/api/http'
import { intakeAdminDeps } from '@/server/intake-admin-deps'

export const dynamic = 'force-dynamic'

/** `intakeForms.rotateKey` */
export const POST = apiRoute<{ id: string }>(async ({ params, context }) =>
  rotateIntakeServerKey(await intakeAdminDeps(context), { id: params.id }),
)
