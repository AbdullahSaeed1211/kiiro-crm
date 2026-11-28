'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { actionError, actionOk, toActionResult, type ActionResult } from '../../action-result'
import { getRequestContext } from '../../container'
import { leadFilterSchema, saveView, saveViewSchema } from '../../saved-views/saved-views'

const saveLeadViewSchema = z.object({ name: z.string().trim().min(1).max(120), filter: leadFilterSchema }).strict()

/** Saves the current lead-list filters as a personal view of the signed-in user. */
export async function saveLeadView(input: unknown): Promise<ActionResult> {
  const parsed = saveLeadViewSchema.safeParse(input)
  if (!parsed.success) return actionError('VALIDATION', 'Give the view a name.')
  const view = saveViewSchema.parse({ recordType: 'lead', ...parsed.data })
  const saved = await saveView(await getRequestContext(), view)
  if (!saved.ok) return toActionResult(saved)
  revalidatePath('/leads')
  return actionOk()
}
