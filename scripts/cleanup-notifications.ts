import { localDate, startOfLocalDay } from '../packages/adapters/cloudflare/src/cron/job-support'
import { SETTINGS_GLOBAL } from '../packages/adapters/payload/src/contracts/names'
import { failAbandonedRuns, pruneRuns } from '../packages/adapters/payload/src/repositories/jobs/hygiene'
import { collapseEpisodes } from '../packages/adapters/payload/src/repositories/jobs/notification-episodes'
import { resolveEnded } from '../packages/adapters/payload/src/repositories/jobs/notification-resolve'
import { RETENTION } from '../packages/platform/src/contracts/retention'
import { demoTarget } from './lib/demo-target'
import { isMain } from './lib/report'
import { localPayloadSecret, WEB_DIR } from './seed/local-env'
import { loadPayload } from './seed/payload'

type Payload = Parameters<typeof collapseEpisodes>[0]

const DAY_MS = 24 * 60 * 60 * 1000
const USAGE = 'usage: pnpm cleanup:notifications [--execute] [--remote <slug>]  (a live run needs OPS_ALLOW_LIVE=1)'

interface Settings {
  readonly timezone: string
  readonly stalledDays: number
}

/** The same cutoffs the scheduled sweep computes for `now`. */
function clocks(settings: Settings, now: number) {
  const today = Date.parse(`${localDate(settings.timezone, now)}T00:00:00.000Z`)
  const stalledBefore = startOfLocalDay(settings.timezone, now) - settings.stalledDays * DAY_MS
  return { today, stalledBefore, now }
}

/** One pass of the one-time cleanup; with `apply` false it only counts. A second run finds nothing left to change. */
async function cleanup(payload: Payload, apply: boolean) {
  const settings = (await payload.findGlobal({ slug: SETTINGS_GLOBAL, depth: 0 })) as unknown as Settings
  const now = Date.now()
  const clock = clocks(settings, now)
  const episodes = await collapseEpisodes(payload, { ...clock, apply })
  const resolved = await resolveEnded(payload, {
    ...clock,
    apply,
    maxPages: Number.POSITIVE_INFINITY,
    exclude: episodes.ids,
  })
  const abandoned = await failAbandonedRuns(payload, {
    apply,
    startedBefore: now - RETENTION.abandonedRunMs,
    maxPages: Number.POSITIVE_INFINITY,
  })
  const pruned = await pruneRuns(payload, {
    apply,
    before: now - RETENTION.finishedRunMs,
    maxPages: Number.POSITIVE_INFINITY,
  })
  return { episodes, resolved, abandoned, pruned }
}

function printReport(apply: boolean, label: string, result: Awaited<ReturnType<typeof cleanup>>): void {
  const { episodes, resolved, abandoned, pruned } = result
  console.log(`cleanup:notifications (${label}) ${apply ? 'executed' : 'dry run, nothing changed'}`)
  console.log(`  duplicate-episode notifications ${apply ? 'deleted' : 'to delete'}: ${String(episodes.duplicates)}`)
  console.log(`  surviving notifications given their episode key: ${String(episodes.rekeyed)}`)
  console.log(
    `  unread notifications whose task or record is done or no longer overdue, ${apply ? 'marked' : 'to mark'} read: ${String(resolved.resolved)} of ${String(resolved.scanned)} scanned`,
  )
  console.log(`  stale running job rows ${apply ? 'marked failed' : 'to mark failed'}: ${String(abandoned)}`)
  console.log(`  finished job rows ${apply ? 'pruned' : 'to prune'}: ${String(pruned)}`)
  if (!apply) console.log('Re-run with --execute to apply.')
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  if (argv.includes('--help')) {
    console.log(USAGE)
    return
  }
  const target = demoTarget(argv, process.env)
  const apply = argv.includes('--execute')
  process.env['PAYLOAD_SECRET'] = localPayloadSecret(WEB_DIR)
  process.chdir(WEB_DIR)
  const seed = await loadPayload()
  printReport(apply, target.label, await cleanup(seed as unknown as Payload, apply))
  await seed.destroy()
}

// Exits explicitly: the local Wrangler proxy keeps the event loop alive.
if (isMain(import.meta.url)) {
  main().then(
    () => process.exit(0),
    (error: unknown) => {
      console.error(error)
      process.exit(1)
    },
  )
}
