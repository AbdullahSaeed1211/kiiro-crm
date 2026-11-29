'use server'

import { revalidatePath } from 'next/cache'
import { actionFailure, type ActionResult } from '../../action-result'
import { answerAsClient, commentAsClient } from '../../billing/portal-approval'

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

/** The client comments on a deliverable or content item from their portal. The token is the only credential. */
export async function commentOnApproval(input: unknown): Promise<ActionResult> {
  try {
    const result = await commentAsClient(input)
    const token = typeof input === 'object' && input !== null && 'token' in input ? String(input.token) : ''
    if (result.ok) revalidatePath(`/portal/${token}`, 'layout')
    return result
  } catch (error) {
    return actionFailure(error, 'commentOnApproval', 'Could not post your comment. Try again.')
  }
}
