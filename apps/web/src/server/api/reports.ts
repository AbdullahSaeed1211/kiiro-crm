import { domainError, err, ok, type Result } from '@ops/kernel'
import type { StageTotal } from '@ops/module-crm'
import { z } from 'zod'
import { readQuery } from '../collaboration/query'
import type { RequestContext } from '../container'
import { loadPipelineSummary } from '../queries/pipeline-insights'
import { resolveReportRange, type ReportRange } from '../queries/report-range'
import { loadRetainerFigures } from '../queries/report-retainers'
import { loadRevenueWon } from '../queries/report-revenue'
import { loadReportFigures } from '../queries/reports'
import { loadTimeReport } from '../time/report'

const reportRangeQuery = z.object({
  range: z.enum(['7d', '30d', '90d', 'ytd', 'custom']).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})

/** The figures page is for owners and managers; the API refuses everyone else with 403. */
function managerOnly(context: RequestContext): Result<true> {
  const { role } = context.actor
  return role === 'owner' || role === 'manager'
    ? ok(true)
    : err(domainError('FORBIDDEN', 'Reports are for owners and managers.'))
}

const rangeBody = (range: ReportRange) => ({ key: range.key, from: range.fromDate, to: range.toDate })

/** Reads `range`, `from` and `to` like the page does, but names a bad custom range instead of falling back. */
function readRange(request: Request): Result<ReportRange> {
  const query = readQuery(request, reportRangeQuery)
  if (!query.ok) return query
  const range = resolveReportRange(query.value)
  if (range.problem === undefined) return ok(range)
  const message = range.problem === 'reversed' ? 'from must not be after to.' : 'Use a real date as YYYY-MM-DD.'
  return err(domainError('VALIDATION', 'Choose a valid date range.', { fields: { from: message, to: message } }))
}

const stageSeries = (stages: readonly StageTotal[]) =>
  stages.map((stage) => ({
    label: stage.name,
    value: stage.count,
    valueMinor: stage.valueMinor,
    category: stage.category,
    color: stage.color,
  }))

/** Deals and leads by stage, lead sources, open pipeline and win rate; the same cached summary the page shows. */
export async function reportPipeline(context: RequestContext): Promise<Result<unknown>> {
  const allowed = managerOnly(context)
  if (!allowed.ok) return allowed
  const summary = await loadPipelineSummary(context)
  const open = summary.dealStages.filter((stage) => !stage.category.startsWith('done'))
  return ok({
    range: null,
    currency: summary.currency,
    totals: {
      openPipelineMinor: open.reduce((sum, stage) => sum + stage.valueMinor, 0),
      openDeals: open.reduce((sum, stage) => sum + stage.count, 0),
      winRate: summary.winRate,
    },
    series: {
      dealsByStage: {
        docs: 'Every deal stage in order: value is the deal count, valueMinor the deal value in minor units of the currency.',
        points: stageSeries(summary.dealStages),
      },
      leadsByStage: {
        docs: 'Every lead stage in order: value is the lead count.',
        points: stageSeries(summary.leadStages),
      },
      leadSources: {
        docs: 'All leads by source, largest first; value is the lead count.',
        points: summary.leadSources.map((source) => ({ label: source.name, value: source.count })),
      },
    },
    docs: {
      openPipelineMinor:
        'Value of deals in stages that are not finished, in minor units; deals in other currencies are left out.',
      winRate: 'Won deals over won plus lost deals, from 0 to 1; null before a deal has closed.',
    },
  })
}

/** Revenue won per calendar month for deals closed in the range. */
export async function reportRevenue(context: RequestContext, request: Request): Promise<Result<unknown>> {
  const allowed = managerOnly(context)
  if (!allowed.ok) return allowed
  const range = readRange(request)
  if (!range.ok) return range
  const revenue = await loadRevenueWon(context, range.value)
  return ok({
    range: rangeBody(range.value),
    currency: revenue.currency,
    totals: {
      valueMinor: revenue.months.reduce((sum, month) => sum + month.valueMinor, 0),
      count: revenue.months.reduce((sum, month) => sum + month.count, 0),
      otherCurrencyCount: revenue.otherCurrencyCount,
    },
    series: {
      revenueWonByMonth: {
        docs: 'Deals in a won stage by the month they closed (UTC); value is the revenue in minor units of the currency, count the deals won. Won deals in another currency are counted but not valued.',
        points: revenue.months.map((month) => ({ label: month.month, value: month.valueMinor, count: month.count })),
      },
    },
  })
}

/** The page's headline totals, per-person breakdown and lead sources for the range. */
export async function reportFigures(context: RequestContext, request: Request): Promise<Result<unknown>> {
  const allowed = managerOnly(context)
  if (!allowed.ok) return allowed
  const range = readRange(request)
  if (!range.ok) return range
  const { key, fromDate, toDate } = range.value
  const figures = await loadReportFigures({ range: key, from: fromDate, to: toDate }, context)
  return ok({
    range: rangeBody(range.value),
    currency: figures.totals.pipelineCurrency,
    timeZone: figures.timeZone,
    totals: figures.totals,
    tables: {
      owners: {
        docs: 'One row per person (id null is unassigned): tasks due in the range and still open, tasks finished in the range, open tasks past their date, leads and deals created in the range, deals won in the range, and the value of their open deals (pipelineCurrency null when currencies are mixed).',
        columns: [
          'id',
          'name',
          'openTasks',
          'completedTasks',
          'overdueTasks',
          'leads',
          'deals',
          'wonDeals',
          'pipelineMinor',
          'pipelineCurrency',
        ],
        rows: figures.owners,
      },
    },
    series: {
      leadSources: {
        docs: 'Leads created in the range by source, largest first; value is the lead count, label null when there is no source.',
        points: figures.leadSources.map((source) => ({ label: source.name, value: source.count })),
      },
    },
  })
}

/** Minutes logged in the range, by person and by project. */
export async function reportTime(context: RequestContext, request: Request): Promise<Result<unknown>> {
  const allowed = managerOnly(context)
  if (!allowed.ok) return allowed
  const range = readRange(request)
  if (!range.ok) return range
  const time = await loadTimeReport(context, { fromMs: range.value.from, toMs: range.value.to - 1 })
  const points = (rows: typeof time.byPerson) =>
    rows.map((row) => ({ id: row.id, label: row.name, value: row.minutes }))
  return ok({
    range: rangeBody(range.value),
    totals: { minutes: time.total },
    series: {
      byPerson: { docs: 'Minutes logged by each person, most first.', points: points(time.byPerson) },
      byProject: { docs: 'Minutes logged on each project, most first.', points: points(time.byProject) },
    },
  })
}

/** Activity of projects marked as retainers: recurring tasks and logged time in the range. */
export async function reportRetainers(context: RequestContext, request: Request): Promise<Result<unknown>> {
  const allowed = managerOnly(context)
  if (!allowed.ok) return allowed
  const range = readRange(request)
  if (!range.ok) return range
  const rows = await loadRetainerFigures(context, range.value)
  return ok({
    range: rangeBody(range.value),
    tables: {
      retainers: {
        docs: 'One row per retainer project, most logged time first: recurring tasks, those due in the range, those overdue, those with nobody assigned, and minutes and entries logged on them in the range.',
        columns: [
          'id',
          'name',
          'recurringTasks',
          'recurringDue',
          'recurringOverdue',
          'recurringUnassigned',
          'loggedMinutes',
          'loggedEntries',
        ],
        rows,
      },
    },
  })
}
