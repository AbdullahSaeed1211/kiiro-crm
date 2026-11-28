import { createGuideRepository } from '@ops/adapter-payload'
import { systemClock } from '@ops/kernel'
import type { GuideDeps } from '@ops/module-work'
import { after } from 'next/server'
import { recordAuditEvent } from './audit/record'
import type { RequestContext } from './container'

export function guideDeps(context: RequestContext): GuideDeps {
  return {
    actor: context.actor,
    clock: systemClock,
    repo: createGuideRepository(context.req),
    // Written after the response (Worker waitUntil); recordAuditEvent logs and swallows its own failures.
    audit: ({ verb, guideId, title, version }) => {
      after(() => recordAuditEvent(context, { verb, summary: title.slice(0, 300), data: { guideId, version } }))
      return Promise.resolve()
    },
  }
}
