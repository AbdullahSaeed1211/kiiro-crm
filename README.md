<div align="center">

# ops-platform

**A white-label CRM and project operations platform for service businesses.**
One codebase. One isolated Worker, database and file store per customer.

[![CI](https://github.com/AbdullahSaeed1211/kiiro-crm/actions/workflows/ci.yml/badge.svg)](https://github.com/AbdullahSaeed1211/kiiro-crm/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%C2%B7%20D1%20%C2%B7%20R2-f38020?logo=cloudflare&logoColor=white)
![Payload](https://img.shields.io/badge/Payload-3.89-1c1c1c)
![License](https://img.shields.io/badge/license-MIT-green)

</div>

**Contents:** [Overview](#overview) · [Screenshots](#screenshots) · [What it does](#what-it-does) · [AI agents](#ai-agents) · [Architecture](#architecture) · [Getting started](#getting-started) · [Quality gates](#quality-gates) · [Releasing](#releasing) · [Documentation](#documentation) · [Contributing](#contributing) · [Licence](#licence)

---

## Overview

ops-platform gives an agency or service team one place to win work and deliver it: leads come in, move through a pipeline, become clients, and start projects with their tasks already laid out.

It is **white-label by construction**. No tenant is the product: names, domains, colours and people live in one file per customer (`<slug>.jsonc` in the tenants directory, kept outside this repository; see [`tenants/README.md`](tenants/README.md)) and in that customer's own settings. Every tenant runs as its own Cloudflare Worker with its own D1 database and R2 bucket, so there are no shared rows and no cross-tenant queries.

Each deployment serves its own tenants, defined outside this repository (see [`tenants/README.md`](tenants/README.md)); on a deployed tenant, sign in at `/login`, and `/api/v1/health` reports the deployed version and migration. The authoritative product specification is [`docs/spec.md`](docs/spec.md); [`docs/architecture.md`](docs/architecture.md) is the short map.

## Screenshots

Taken from the demo workspace, where every name, company and number is fictional. `pnpm docs:screenshots` retakes them from a running app that holds the demo data.

| Today                                                                                               | Tasks                                                                                             |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| ![Today with attendance and the person's queues](docs/screenshots/dashboard.png)                    | ![Tasks table with view tabs](docs/screenshots/tasks.png)                                         |
| **Client**                                                                                          | **Leads board**                                                                                   |
| ![A client with billing, projects, contacts and deals](docs/screenshots/client.png)                 | ![Lead board by stage](docs/screenshots/leads-board.png)                                          |
| **Deals board**                                                                                     | **Task board**                                                                                    |
| ![Deal board by stage](docs/screenshots/deals-board.png)                                            | ![Task board by stage](docs/screenshots/tasks-board.png)                                          |
| **Figures**                                                                                         | **Task with logged time**                                                                         |
| ![Figures with pipeline charts](docs/screenshots/figures.png)                                       | ![A task with its properties and logged time](docs/screenshots/task-detail.png)                   |
| **Client portal**                                                                                   | **Portal links**                                                                                  |
| ![Client portal with a client's invoices, quotes and project progress](docs/screenshots/portal.png) | ![Portal links on a client's Billing tab](docs/screenshots/portal-card.png)                       |
| **Settings**                                                                                        | **Sales settings**                                                                                |
| ![Settings with every group in view](docs/screenshots/settings.png)                                 | ![Lead rules and email templates on the Sales settings page](docs/screenshots/sales-settings.png) |

<p align="center">
  <img src="docs/screenshots/mobile-dashboard.png" alt="Dashboard on a phone" width="260">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-leads.png" alt="Leads on a phone" width="260">
</p>

## What it does

| Area                | Capabilities                                                                                                                                                                                                                                                                                               |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lead intake**     | Public intake endpoints with exact-origin CORS, Turnstile, rate limiting and server keys; form answers mapped to lead fields and custom fields; a hosted form builder with a public page and embed code; a lead-assignment rule that hands new leads to people in turn.                                    |
| **Pipeline**        | Configurable workflows per record type; lead and deal boards with drag-and-drop and rollback; stage requirements that name the missing fields; a first-response target that flags leads waiting too long.                                                                                                  |
| **Lead management** | Search, owner and source filters, saved views, bulk assign and bulk stage move, phone cards, duplicate warnings, next-action dates with an overdue marker, notes, editable details, and one-step conversion to contact, organization and deal.                                                             |
| **Deals to work**   | A won deal starts an onboarding project from a playbook, with its tasks and due dates, and links back to the lead it came from.                                                                                                                                                                            |
| **Clients**         | One page per client: contacts, leads, deals, projects, tasks, files, email, notes and, for owners and managers, quotes, invoices and what the client owes. A task can be made for a client and for someone, from the menu, the client page or the task panel. See [client hub](docs/design/client-hub.md). |
| **Billing**         | Quotes that become invoices, line items with tax, status from draft to paid, emailed to the client. Owners and managers only.                                                                                                                                                                              |
| **Client portal**   | A private link for a client contact: their quotes, invoices and project progress, with Accept and Decline on quotes. No password. Owners and managers send and revoke links from the client's Billing tab.                                                                                                 |
| **Work**            | Tasks with a table, board, calendar and a timeline coloured by stage; projects with members and progress; subtasks; a mobile layout throughout, and a Today screen per person that leads with attendance.                                                                                                  |
| **Attendance**      | Self check-in/out at `/attendance`, personal history and an owner/manager team view. Employee-reported and server-received times are stored separately as Unix milliseconds and displayed in the employee's local timezone. Rules live in [spec §10.2](docs/spec.md#102-work-opsmodule-work).              |
| **Custom fields**   | Tenant-defined fields on organizations, contacts, leads and deals, with visibility rules.                                                                                                                                                                                                                  |
| **Email**           | Per-record email threads, reusable templates, and inbound routing to the right record.                                                                                                                                                                                                                     |
| **Newsletter**      | Opt-in through contacts or a lead form question, named audiences, a signed one-click unsubscribe link, and a campaign history.                                                                                                                                                                             |
| **Reporting**       | Figures with owner breakdowns, and pipeline charts: open pipeline, revenue won per month, win rate, deals and leads by stage, lead sources.                                                                                                                                                                |
| **Data**            | CSV import of organizations, contacts, leads and deals with a dry-run check and per-row report, CSV export of organizations, contacts, leads and deals, and an archive with restore.                                                                                                                       |
| **Access**          | Owner, manager and staff roles with record-level scope, groups, invitations, and an audit trail of activity.                                                                                                                                                                                               |
| **AI agents**       | Agent members with tokens, an atomic work queue with leases, versioned procedures, one-call completion, and built-in OAuth for MCP clients (see [AI agents](#ai-agents)).                                                                                                                                  |

## Daily work

Start in **Today** to plan your work and mark attendance. Each planned task offers completion, carry forward to tomorrow without changing its deadline, or a blocker with the person needed to help. Use **Tasks > Assigned by me** to follow work you handed off. Tasks distinguish one responsible person, collaborators and read-only watchers; in-app assignment alerts link recipients to the task and respect their notification preferences. The [work contract](docs/spec.md#102-work-opsmodule-work) defines responsibility, visibility and calendar-day behavior.

## UX standard

Every screen must make the agency's next action obvious. This is an acceptance requirement for new and changed UI, not a claim that every existing screen meets it.

- Give each screen one clear primary action, with plain labels and useful defaults.
- Show only the information needed for the current task. Put advanced controls under a clearly labelled “More” menu or in details.
- Ask for fields only when they are needed. Keep optional inputs collapsed until relevant, and avoid redundant confirmations for reversible actions.
- Show immediate pending, success and failure feedback. Preserve entered data on failure and prevent duplicate submissions.
- Keep navigation, titles and available actions stable while data loads. Reserve space for changing content instead of replacing static UI with skeletons.
- Keep common actions usable on a phone and by keyboard. Dialogs must close predictably and return focus to their trigger.
- Preserve permissions, required validation and audit data when simplifying presentation. Never hide an error or silently treat a failed save as success.

For attendance, put **Check in / Check out** first and history below. Keep earlier-time reporting optional; show audit timestamps in record details rather than crowding the main view. This is the target presentation; the stored timestamp and access rules remain in [spec §10.2](docs/spec.md#102-work-opsmodule-work).

The [agency UX simplification plan](docs/plans/agency-ux-simplification.md) turns this standard into ordered work, with production observations, six source-level references and acceptance criteria. Its [agent execution backlog](docs/plans/agency-ux-simplification.md#agent-execution-backlog) defines work packages, dependencies, completion-driven coordination and push/deployment evidence. It is a proposal, not a completed release.

## Agency pilot priorities

The next acceptance pass focuses on daily agency work. These are verification and refinement priorities, not a claim that every workflow is complete:

1. Walk through each staff role. Confirm assigned clients, tasks and personal calendars are visible, and unrelated restricted work stays hidden.
2. Validate the content workflow from work orders through design delivery, review and approval, then publishing in GoHighLevel. For an agency tenant such as the example, work orders are supplied by the 23rd and designs are due by the 3rd of the following month. Keep Drive assets as links; do not infer designer deadlines from historical publishing dates.
3. Refine the Today screen around overdue work, upcoming deliveries, callbacks and approvals, with a clear next action for each item.
4. Configure actual working hours and shift timezones before adding automatic late/absent labels or missed-checkout reminders. Unix timestamps define storage, not an employee's shift.

Attendance is available at `/attendance`. Automatic shift-based attendance rules remain undefined; [spec §10.2](docs/spec.md#102-work-opsmodule-work) owns the attendance contract. The broader engineering work is tracked in the [roadmap](docs/roadmap.md) and [backlogs](docs/backlog/).

## AI agents

Agents are team members. An owner creates an agent member and mints a token (optionally read-only); the agent then claims tasks from a queue with an atomic lease, receives the team's matching written procedures with each claim, completes work with a note and logged time in one call, and hands anything it cannot finish back with a reason. Every step is recorded in the activity feed, so webhooks and reports see agent work like anyone else's.

- **Work queue and leases:** `GET /api/v1/tasks/queue`, then claim, heartbeat, release and complete; twenty parallel claims on one task produce exactly one winner.
- **Guides:** versioned Markdown procedures that match a task by record type, project, group and keywords, and that agents can edit as drafts.
- **OAuth 2.1 built in:** each deployment is its own authorization server (discovery, dynamic client registration, PKCE, rotating refresh tokens), so MCP clients connect with a normal sign-in and act with the signed-in person's role.
- **Safe by default:** agents are staff-role members, pool tasks are visible to agents only, read-only tokens cannot write, and revocation applies within 15 seconds.

See [`docs/guides/agents.md`](docs/guides/agents.md). The companion gateway [ops-mcp](https://github.com/AbdullahSaeed1211/ops-mcp) exposes these operations as MCP tools for Claude, Codex and other clients.

## Architecture

```mermaid
flowchart TB
  subgraph tenant["One per customer"]
    W["Cloudflare Worker<br/>Next.js + Payload"]
    D[("D1 database")]
    R[("R2 bucket")]
    W --- D
    W --- R
  end
  Site["Customer website<br/>(intake forms)"] -->|"POST /api/v1/intake/…"| W
  Staff["Staff (desktop, phone)"] --> W
  W -->|"Email Service"| Mail["Outbound email"]
  Mail -.->|"inbound routing"| W
```

The code is layered, and the layers are enforced by ESLint boundaries and dependency-cruiser, not by convention:

```mermaid
flowchart LR
  kernel --> platform --> modules["modules<br/>crm · work · intake · mail · identity"]
  platform --> adapters["adapters<br/>payload · cloudflare"]
  modules --> web["apps/web<br/>composition root"]
  adapters --> web
  ui["ui<br/>components, no data fetching"] --> web
```

- `kernel` imports nothing from the workspace; `platform` imports only `kernel`.
- `modules/*` hold business rules and use cases; they never import another module, an adapter, the UI, or Payload, Next, React or Cloudflare APIs.
- Only `adapters/payload` imports Payload. `ui` never fetches data. `apps/web` is the only place everything meets.

## Repository layout

```text
apps/
  web/            composition root: Next.js, Payload, OpenNext, the Worker entry
  mail-router/    platform-domain inbound email router Worker
packages/
  kernel/         Result, errors, clock, logger
  platform/       permissions, workflows, ports
  modules/        crm, work, intake, mail, identity
  adapters/       payload (collections, access, repositories), cloudflare (mail, cron, intake)
  ui/             vendored shadcn components and composites
  templates/      vertical templates as typed data
scripts/          quality checks, config generation, seed, provisioning and deploy
tenants/          example.jsonc only; real tenants live in $KIIRO_TENANTS_DIR
docs/             spec, architecture, roadmap, plans, ADRs, backlogs, runbooks
```

Each package has a README with its purpose and public API.

## Getting started

**Prerequisites:** Node.js 22 and pnpm 10.34.5. With `manage-package-manager-versions=true` in `.npmrc`, any pnpm 10 switches to the pinned version.

```sh
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
pnpm db:reset:local   # recreates the local D1 database from the migrations
pnpm seed:dev         # idempotent base data
pnpm seed:demo        # optional: a rich demo workspace for pitching (see below)
pnpm dev              # http://localhost:3000
```

`.dev.vars` holds local secrets; the example values work for development. Both database scripts refuse to run against a remote environment.

The seed creates a neutral "Demo Agency" workspace with four local users (`owner@example.test` and three staff) that share one development password, defined in `scripts/seed/data.ts`. **It is for local databases only; never reuse it anywhere else.** Sign in at `/login`; the Payload admin panel lives at `/admin` and is not part of customer navigation.

### Demo data for pitches

`pnpm seed:demo` adds a large, deterministic sample workspace on top of the base seed: 36 organizations across twelve industries, about 100 contacts, 130 leads, 90 deals with stage history, about 30 projects with 270 tasks, notes, email threads, sent newsletters, custom fields and email templates, spread over the last five months so the dashboard and Figures are full. `pnpm seed:purge` removes exactly what `seed:demo` created and nothing else. Both refuse to run against a remote database.

## Everyday commands

| Command                 | What it does                                                      |
| ----------------------- | ----------------------------------------------------------------- |
| `pnpm dev`              | Next.js dev server with locally emulated Cloudflare bindings      |
| `pnpm verify:fast`      | format check, typecheck, lint and tests for changed files         |
| `pnpm verify`           | every quality gate, tests, build and bundle size                  |
| `pnpm test`             | Vitest unit tests with coverage                                   |
| `pnpm test:integration` | Payload on a local D1 copy: scope, conflicts, duplicates          |
| `pnpm test:e2e`         | Playwright tests against a running app                            |
| `pnpm gen:wrangler`     | regenerates `apps/web/wrangler.jsonc` from `$KIIRO_TENANTS_DIR`   |
| `pnpm tenants:deploy`   | releases to every tenant, with migrations, smoke checks, rollback |

## Quality gates

`pnpm verify` runs, in order: format, typecheck, lint, dependency rules, unused code, duplication, brand and vocabulary checks, lint-waiver budget, docs, unit and integration tests, build and bundle size. CI runs it on every pull request and push to `main`.

- TypeScript strict, with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`; no `any`, non-null assertions or enums.
- Cyclomatic complexity 8, at most 80 lines per function and 250 per file, at most two positional parameters.
- Lint waivers are scoped, must give a reason, and are capped by a budget that only goes down.
- No brand or customer names in `apps/` and `packages/`; duplication kept under 2%.

## Releasing

A release builds once and rolls out tenant by tenant. For each tenant the loop takes a database restore point, runs migrations, deploys, and runs smoke checks (health, sign-in, file storage, and an email delivery check); any failure rolls the tenant's code back.

```sh
pnpm verify
pnpm --filter web exec opennextjs-cloudflare build
OPS_ALLOW_LIVE=1 pnpm tenants:deploy --tag vX.Y.Z --execute
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z
```

Pushing a `v*` tag also starts the GitHub Deploy workflow, which checks out the private tenants repository and needs each tenant's `INTERNAL_SECRET_<SLUG>` line in the `TENANT_INTERNAL_SECRETS` secret to be current. See [`docs/runbooks/deploy.md`](docs/runbooks/deploy.md), plus the runbooks for backup and restore, rollback, incidents, tenant provisioning and customer onboarding.

## Documentation

| Read                                                                                                                                                   | For                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [`docs/guides/owner-guide.md`](docs/guides/owner-guide.md)                                                                                             | setting up and running a workspace as its owner                              |
| [`docs/guides/what-you-can-set-up.md`](docs/guides/what-you-can-set-up.md)                                                                             | what a team can set up, in order of payoff, and what each needs              |
| [`docs/guides/agents.md`](docs/guides/agents.md)                                                                                                       | connecting AI agents: queue, leases, guides, OAuth and safety                |
| [`docs/guides/staff-quickstart.md`](docs/guides/staff-quickstart.md)                                                                                   | working leads, clients and tasks day to day                                  |
| [`docs/spec.md`](docs/spec.md)                                                                                                                         | authoritative product behavior                                               |
| [`docs/architecture.md`](docs/architecture.md)                                                                                                         | the short map and the conventions every change keeps                         |
| [`docs/roadmap.md`](docs/roadmap.md)                                                                                                                   | the order in which open work ships                                           |
| [`docs/plans/us-calling.md`](docs/plans/us-calling.md)                                                                                                 | calling acceptance rules, configuration and live activation evidence         |
| [`docs/plans/intake-task-project-destinations.md`](docs/plans/intake-task-project-destinations.md)                                                     | proposal: intake forms that create tasks or projects, with or without a lead |
| [`docs/backlog/`](docs/backlog/)                                                                                                                       | open code-health and UX findings                                             |
| [`docs/adr/`](docs/adr/)                                                                                                                               | architecture decisions                                                       |
| [`docs/design/navigation.md`](docs/design/navigation.md), [`ui-language.md`](docs/design/ui-language.md), [`client-hub.md`](docs/design/client-hub.md) | how people move around, the visual rules, and how a client is organized      |
| [`docs/performance.md`](docs/performance.md), [`net-gain.md`](docs/net-gain.md)                                                                        | how requests are kept lean, measured, and what changed                       |
| [`docs/product-readiness.md`](docs/product-readiness.md)                                                                                               | what a white-label buyer gets, and what still blocks a sale                  |
| [`docs/design/self-serve-saas.md`](docs/design/self-serve-saas.md)                                                                                     | the proposal for self-serve signup and provisioning                          |
| [`docs/runbooks/`](docs/runbooks/)                                                                                                                     | deploy, backup, rollback, incident and onboarding procedures                 |
| [`AGENTS.md`](AGENTS.md)                                                                                                                               | where code lives, golden examples and working rules                          |

## Contributing

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the checks every change passes, and conventions: Conventional Commits, a `Verified:` line for behaviour changes, findings in `docs/backlog/` and decisions in `docs/adr/`. Report security issues privately as described in [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE), copyright 2026 Abdullah Saeed ([ADR-0003](docs/adr/0003-licence.md)). The licence covers the code; hosting, support and data handling for a customer are agreed separately. Third-party code keeps its licence notice under [`third_party/`](third_party/).
