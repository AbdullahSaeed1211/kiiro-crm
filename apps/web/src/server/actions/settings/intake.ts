'use server'

import { revalidatePath } from 'next/cache'
import {
  createIntakeForm as createForm,
  rotateIntakeServerKey as rotateKey,
  saveIntakeFormFields as saveFields,
  updateIntakeForm as updateForm,
} from '@ops/module-intake'
import { actionFailure, actionOk, toActionResult, type ActionResult } from '../../action-result'
import { requireRole } from '../../auth/context'
import { intakeAdminDeps } from '../../intake-admin-deps'

const INTAKE_PATH = '/settings/intake'

export async function createIntakeForm(input: unknown): Promise<ActionResult> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await createForm(await intakeAdminDeps(context), input)
    if (!result.ok) return toActionResult(result)
    revalidatePath(INTAKE_PATH)
    return actionOk()
  } catch (error) {
    return actionFailure(error, 'createIntakeForm', 'Unable to create intake form.')
  }
}

export async function updateIntakeForm(input: unknown): Promise<ActionResult> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await updateForm(await intakeAdminDeps(context), input)
    if (result.ok) revalidatePath(INTAKE_PATH)
    return toActionResult(result)
  } catch (error) {
    return actionFailure(error, 'updateIntakeForm', 'Unable to update intake form.')
  }
}

/** Adds a new hashed server credential and returns the plaintext exactly once for copying. */
export async function rotateIntakeServerKey(input: unknown): Promise<ActionResult<{ serverKey: string }>> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await rotateKey(await intakeAdminDeps(context), input)
    if (result.ok) revalidatePath(INTAKE_PATH)
    return toActionResult(result)
  } catch (error) {
    return actionFailure(error, 'rotateIntakeServerKey', 'Unable to create server key.')
  }
}

/** Saves the questions a hosted form shows and where each answer goes. */
export async function saveIntakeFormFields(input: unknown): Promise<ActionResult> {
  const context = await requireRole('owner', 'manager')
  try {
    const result = await saveFields(await intakeAdminDeps(context), input)
    if (result.ok) revalidatePath(INTAKE_PATH)
    return toActionResult(result)
  } catch (error) {
    return actionFailure(error, 'saveIntakeFormFields', 'Unable to save the form questions.')
  }
}
