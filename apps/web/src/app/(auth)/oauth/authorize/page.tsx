import { checkAuthorization, type AuthorizationRequest, type OAuthMember } from '@ops/module-identity'
import { buttonVariants } from '@ops/ui/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@ops/ui/components/ui/card'
import { Label } from '@ops/ui/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@ops/ui/components/ui/native-select'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { OAUTH_COPY, type OAuthCopy } from '../../../../i18n/oauth-copy'
import { catalogFor, fill } from '../../../../i18n/locale'
import { decideOAuthConsent } from '../../../../server/oauth/consent'
import { oauthDeps, oauthLocale } from '../../../../server/oauth/deps'
import { authorizeQuery, errorReasonOf } from '../../../../server/oauth/query'
import { consentContext, needsSameSiteHop } from '../../../../server/oauth/session'
import { ConsentButtons } from './consent-buttons'

export const metadata: Metadata = { title: 'Connect an app', robots: { index: false } }
export const dynamic = 'force-dynamic'

type SearchParams = Record<string, string | string[] | undefined>

function ErrorCard({ copy, message }: Readonly<{ copy: OAuthCopy; message: string }>) {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-xl">{copy.errorTitle}</CardTitle>
        <CardDescription role="alert">{message}</CardDescription>
      </CardHeader>
    </Card>
  )
}

function ConnectAs({ copy, agents }: Readonly<{ copy: OAuthCopy; agents: readonly OAuthMember[] }>) {
  if (agents.length === 0) return null
  return (
    <div className="space-y-2">
      <Label htmlFor="oauth-act-as">{copy.connectAs}</Label>
      <NativeSelect id="oauth-act-as" name="actAs" className="w-full" aria-describedby="oauth-act-as-hint">
        <NativeSelectOption value="">{copy.connectAsMe}</NativeSelectOption>
        {agents.map((agent) => (
          <NativeSelectOption key={agent.id} value={agent.id}>
            {agent.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <p id="oauth-act-as-hint" className="text-xs text-muted-foreground">
        {copy.connectAsHint}
      </p>
    </div>
  )
}

function ContinueCard({ copy, app, href }: Readonly<{ copy: OAuthCopy; app: string; href: string }>) {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="text-xl">{copy.title}</CardTitle>
        <CardDescription>{fill(copy.continueIntro, { app })}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href={href} prefetch={false} className={buttonVariants({ size: 'lg', className: 'w-full' })}>
          {copy.continue}
        </Link>
      </CardContent>
    </Card>
  )
}

interface ConsentProps {
  readonly copy: OAuthCopy
  readonly request: AuthorizationRequest
  readonly query: Readonly<Record<string, string>>
  readonly person: string
  readonly agents: readonly OAuthMember[]
}

function ConsentCard({ copy, request, query, person, agents }: ConsentProps) {
  return (
    <Card className="w-full">
      <form action={decideOAuthConsent}>
        <CardHeader>
          <CardTitle className="text-xl">{copy.title}</CardTitle>
          <CardDescription>{fill(copy.intro, { app: request.client.clientName })}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="font-medium">{copy.accessLabel}</p>
            <p className="mt-1 text-muted-foreground">
              {request.scope === 'read_only' ? copy.readOnly : copy.fullAccess}
            </p>
          </div>
          <p>
            <span className="text-muted-foreground">{copy.signedInAs}</span>{' '}
            <span className="font-medium">{person}</span>
          </p>
          <ConnectAs copy={copy} agents={agents} />
          {Object.entries(query).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <ConsentButtons approve={copy.approve} deny={copy.deny} />
          <p className="text-xs text-muted-foreground">{copy.footnote}</p>
        </CardContent>
      </form>
    </Card>
  )
}

const personOf = (user: Record<string, unknown>): string =>
  [user.name, user.email].find((value): value is string => typeof value === 'string' && value !== '') ?? ''

export default async function OAuthAuthorizePage({ searchParams }: Readonly<{ searchParams: Promise<SearchParams> }>) {
  const params = await searchParams
  const query = authorizeQuery(params)
  const deps = await oauthDeps()
  const [locale, step] = await Promise.all([oauthLocale(deps.payload), checkAuthorization(deps, query)])
  const copy = catalogFor(OAUTH_COPY, locale)
  const failed = errorReasonOf(params)
  if (failed !== undefined) return <ErrorCard copy={copy} message={copy.errors[failed]} />
  if (step.kind === 'error') return <ErrorCard copy={copy} message={copy.errors[step.reason]} />
  if (step.kind === 'redirect') redirect(step.location)
  const self = `/oauth/authorize?${new URLSearchParams(query)}`
  const context = await consentContext()
  if (context === null && (await needsSameSiteHop(deps.payload)))
    return <ContinueCard copy={copy} app={step.request.client.clientName} href={self} />
  if (context === null) redirect(`/login?next=${encodeURIComponent(self)}`)
  const agents = context.actor.role === 'owner' ? await deps.store.agentMembers() : []
  return (
    <ConsentCard copy={copy} request={step.request} query={query} person={personOf(context.user)} agents={agents} />
  )
}
