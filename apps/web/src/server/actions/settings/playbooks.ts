'use server'

import { replacePlaybooks } from '@ops/module-work'
import { revalidatePath } from 'next/cache'
import { actionFailure, actionOk, toActionResult, type ActionResult } from '../../action-result'
import { requireRole } from '../../auth/context'
import { playbookDeps } from '../../settings/playbooks'

/** Saves the tenant's onboarding playbooks; owners and managers only, at most one runs on won deals. */
export async function savePlaybooks(input: unknown): Promise<ActionResult> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await replacePlaybooks(playbookDeps(context), input)
    if (!result.ok) return toActionResult(result)
    revalidatePath('/settings/playbooks')
    return actionOk()
  } catch (error) {
    return actionFailure(error, 'savePlaybooks', 'Unable to save playbooks.')
  }
}
