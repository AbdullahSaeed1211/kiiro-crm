import { getCloudflareContext } from '@opennextjs/cloudflare'
import { ok, type Result } from '@ops/kernel'
import { LEASE_DEFAULT_SECONDS, LEASE_MAX_SECONDS, LEASE_MIN_SECONDS } from '@ops/module-work'
import { capabilityFlags } from '@ops/platform'
import { getOutboundEmailEnabled } from '../capabilities'
import { brandPresentation } from '../branding/presentation'
import { tenantBrandDefaults } from '../branding/tenant-defaults'
import { getWorkspaceSettings, type ProductContext } from '../auth/context'
import { smsConfig } from '../sms/transport'
import { voiceRuntime } from '../voice/deps'
import { MAX_LIMIT } from './page-window'

const text = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value !== '' ? value : fallback

async function groupsOf(context: ProductContext): Promise<{ id: string; name: string }[]> {
  const ids = context.actor.groupIds.map(String)
  if (ids.length === 0) return []
  const found = await context.payload.find({
    collection: 'groups',
    where: { id: { in: ids } },
    sort: ['name', 'id'],
    limit: ids.length,
    pagination: false,
    depth: 0,
    overrideAccess: false,
    req: context.req,
  })
  return found.docs.map((group) => ({ id: group.id, name: text(group.name, '') }))
}

function workspaceOf(settings: Record<string, unknown>) {
  return {
    name: brandPresentation({ ...settings, ...tenantBrandDefaults() }).appName,
    currency: text(settings.currency, 'USD'),
    timezone: text(settings.timezone, 'UTC'),
    locale: text(settings.locale, 'en'),
  }
}

async function featuresOf(context: ProductContext) {
  const { env } = await getCloudflareContext({ async: true })
  const [calling, email] = await Promise.all([
    voiceRuntime(context).then((runtime) => runtime.configured),
    getOutboundEmailEnabled(),
  ])
  return { calling, email, sms: smsConfig(env) !== undefined, portal: true, intakeForms: true }
}

/** `GET /api/v1/capabilities`: who the caller is, what it may do, what the workspace has on, and the API limits. */
export async function loadCapabilities(context: ProductContext): Promise<Result<unknown>> {
  const { actor, user, token } = context
  const kind = user.kind === 'agent' ? 'agent' : 'human'
  const readOnly = token?.readOnly === true
  const [settings, groups, features] = await Promise.all([
    getWorkspaceSettings(),
    groupsOf(context),
    featuresOf(context),
  ])
  return ok({
    actor: {
      id: actor.id,
      name: text(user.name, ''),
      role: actor.role,
      kind,
      readOnly,
      workProfile: actor.workProfile ?? null,
      groups,
      recordTypes: actor.role === 'staff' && actor.recordTypes !== undefined ? [...actor.recordTypes] : null,
    },
    workspace: workspaceOf(settings),
    can: capabilityFlags({ actor, kind, readOnly }),
    features,
    limits: {
      leaseSecondsDefault: LEASE_DEFAULT_SECONDS,
      leaseSecondsMin: LEASE_MIN_SECONDS,
      leaseSecondsMax: LEASE_MAX_SECONDS,
      listPageMax: MAX_LIMIT,
    },
    api: { openapi: '/api/v1/openapi.json' },
  })
}
