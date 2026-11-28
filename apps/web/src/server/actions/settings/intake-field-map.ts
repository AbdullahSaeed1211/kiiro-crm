'use server'

import { revalidatePath } from 'next/cache'
import { saveIntakeFieldMap as saveFieldMap } from '@ops/module-intake'
import { actionFailure, toActionResult, type ActionResult } from '../../action-result'
import { requireRole } from '../../auth/context'
import { intakeAdminDeps } from '../../intake-admin-deps'

/** Saves which lead field (built-in or custom) each named form answer fills. */
export async function saveIntakeFieldMap(input: {
  readonly id: string
  readonly fieldMap: unknown
}): Promise<ActionResult> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await saveFieldMap(await intakeAdminDeps(context, true), input)
    if (result.ok) revalidatePath('/settings/intake')
    return toActionResult(result)
  } catch (error) {
    return actionFailure(error, 'saveIntakeFieldMap', 'Unable to save the field mapping.')
  }
}
