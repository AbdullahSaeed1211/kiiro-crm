import { createCrmRepository } from '@ops/adapter-payload'
import { revenueWonByMonth, type RevenueWon } from '@ops/module-crm'
import type { RequestContext } from '@/server/container'
import { loadLeanRows } from './report-rows'
import type { ReportRange } from './report-range'

/** Revenue won per month for the deals closed in the range, from the same lean rows the figures page reads. */
export async function loadRevenueWon(context: RequestContext, range: ReportRange): Promise<RevenueWon> {
  const [{ deals }, workflow] = await Promise.all([
    loadLeanRows(context, range),
    createCrmRepository(context.req).loadDefaultWorkflow('deal'),
  ])
  return revenueWonByMonth({
    deals,
    dealStages: workflow.ok ? workflow.value.stages : [],
    from: range.from,
    to: range.to,
  })
}
