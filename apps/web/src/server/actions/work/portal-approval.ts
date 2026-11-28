'use server'

import { revalidatePath } from 'next/cache'
import { actionFailure, type ActionResult } from '../../action-result'
import { answerAsClient } from '../../billing/portal-approval'

/** The client approves a deliverable or asks for changes from their portal. The token is the only credential. */
export async function answerApproval(input: unknown): Promise<ActionResult> {
  try {
    const result = await answerAsClient(input)
    const token = typeof input === 'object' && input !== null && 'token' in input ? String(input.token) : ''
    if (result.ok || result.error.code === 'CONFLICT') revalidatePath(`/portal/${token}`, 'layout')
    return result
  } catch (error) {
    return actionFailure(error, 'answerApproval', 'Could not save your answer. Try again.')
  }
}
