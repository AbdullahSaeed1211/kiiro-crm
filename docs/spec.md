# Ops Platform — One-Shot Agent Execution Spec

> This document is the complete, self-sufficient build specification. A lead orchestrator agent and its worker agents build the product
> end to end from this document and the repository alone. All versions and platform facts were verified against npm and official docs on
> 13 September 2026.

## Context
Service businesses (legal, home inspection, health, accounting, real estate, travel, education, hospitality, agencies) typically run leads and client work
through email inboxes and Google Sheets with no system of record. We are building a **white-label CRM + project/task operations platform**, owned and run by a
neutral **platform operator**: one shared codebase, deployed as an **isolated instance per customer tenant** on Cloudflare (Worker + D1 + R2 + Email).
Customers are tenants and never own platform infrastructure. The first customer is Acme Agency (a web agency whose portfolio spans these verticals); LMPM is the second. The code must be domain-agnostic at its core,
brand-free, strictly clean (complexity-gated), documented, and free of bloat.

---

## 0. Working in this repository
Agents and engineers work from [`AGENTS.md`](../AGENTS.md) and the task skills in `.claude/skills/`. This section keeps only the rules that protect the product: broken contracts, security gaps, tenant leaks, data loss and architecture drift. Ordinary implementation choices are not a formal process.

### 0.1 Roles and source of truth
**Lead:** owns the outcome. Plans each milestone, writes contracts, splits work into tasks with disjoint file ownership, reviews and integrates results, runs deployment checks, and makes acceptance decisions.
**Worker:** an agent session or engineer executing one task. Workers make ordinary implementation choices inside the files they own. Shared questions go through the lead.
**Source of truth, in order:** accepted ADRs (they amend the spec sections they name), then this spec, then the decision register, then tests, then repository state. Chat history and tool memory are never authoritative.

### 0.2 Ownership
**Lead-owned:** architecture; authorization and permissions; security-sensitive behavior; database consistency and transaction semantics; tenant isolation; domain-model decisions; migration strategy (only the lead generates migrations);
contracts between workstreams; dependency changes; integration between workstreams; final review; milestone acceptance.
**Delegable:** research; schema implementation against contracts; UI composites and pages; tests; fixtures and seed data; scripts outside tenant-isolation logic; lint and type fixes; isolated integrations; CRUD.

### 0.3 Escalation to the human owner
Only for: missing credentials or account access; an unavailable external service; destructive or irreversible actions (production data changes, data restores, DNS changes on client zones, deleting cloud resources);
a contradiction inside this spec; a platform limitation that changes the architecture; copying non-permissive source; relaxing a quality gate; unprovable tenant isolation.

### 0.4 Decide and record
Choices this spec does not dictate: pick the simplest option consistent with the architecture and proceed. Choices that affect other workstreams, public contracts, data shape, security or tenancy go to the lead,
who records them in `docs/decisions/decision-register.md` (ID, decision, rationale, date).

### 0.5 Lead-reviewed paths
Workers do not change these paths without the lead; the lead reviews every diff that touches them.
```text
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
eslint.config.js
vitest.config.ts
playwright.config.ts
tooling/
docs/spec.md
docs/decisions/
docs/adr/
tenants/
.github/workflows/deploy.yml
scripts/gen-wrangler.ts
scripts/lib/tenant-schema.ts
apps/mail-router/
apps/web/package.json
apps/web/worker.ts
apps/web/wrangler.jsonc
apps/web/src/payload.config.ts
apps/web/src/migrations/
apps/web/src/server/http-policy.ts
apps/web/src/server/session.ts
packages/kernel/src/contracts/
packages/platform/src/contracts/
packages/platform/src/permissions/
packages/modules/crm/src/ports/
packages/modules/work/src/ports/
packages/modules/intake/src/ports/
packages/modules/mail/src/ports/
packages/adapters/payload/src/contracts/
packages/adapters/payload/src/access/
packages/adapters/payload/src/uow/
packages/adapters/cloudflare/src/contracts/
packages/ui/src/contracts/
```

### 0.6 Execution loop
1. **Plan:** the lead turns the §21.3 rows for a milestone into tasks, adjusting them to the repository state.
2. **Contracts first:** contract and port changes merge before dependent work starts.
3. **Run in parallel:** workers share one checkout and one branch per milestone. Each task names the files it owns; parallel tasks never own the same file. Workers do not commit; the lead commits reviewed work.
4. **Fast loop:** workers run `pnpm verify:fast` while working. Formatting and lint fixes are applied automatically and never count as a failed attempt.
5. **Review:** the lead reads each diff and checks for duplicate abstractions, authorization gaps and tenant-specific code, then runs the full `pnpm verify` after each wave.
6. **Fix:** a defect found in review is fixed with a failing product test first (see the `fix-bug` skill) and committed as `fix(...)`.
7. **Accept:** the lead runs the §21.2 row and required runtime checks, and adds the milestone outcome to [`docs/history.md`](history.md).

Workers report completion once, when their task is done or blocked. The lead does not poll a running worker.

### 0.7 Functional versus UX acceptance
Functional completion and visual or interaction acceptance are separate gates. Every UI task records reference captures and measurable constraints before implementation, then supplies desktop and 390 px evidence after implementation. Evidence covers typography, spacing, control density, focus states, empty, loading and error states, responsive layout, and raw persisted-ID leakage. Every drawer and dialog is exercised from each origin through backdrop, Escape, close button, footer action, browser Back, direct URL, focus return and scroll containment. References are behavior and layout inputs; deviations are documented. The lead may not close a milestone while any UX gate is open. User findings after a wave go into the UX backlog in `docs/ux/`.

### 0.8 Milestone completion
Complete when: its tasks are merged and reviewed; the §21.2 acceptance row passes with evidence; authorization is tested; required runtime checks pass on the real target; risks are documented.

### 0.9 Operating assumptions
- **Credentials stay with the lead:** workers implement and test locally (local D1 and R2 emulation, fixtures, Turnstile test keys, console mailer). Every authenticated Cloudflare, GitHub, DNS or email operation (`wrangler deploy`, `d1 create`, `secret bulk`, remote migrations, dashboard steps) is performed by the lead. Workers never receive tokens or secrets.
- **Preflight (start of every session):** verify Node 22 and pnpm 10.34.5, `pnpm install --frozen-lockfile`, reference repositories present (§0.11), and, for the lead, `wrangler whoami` and the prerequisites for the current milestone (§20.1 for M8). Missing items that block the milestone trigger §0.3.

### 0.10 Human involvement
The build runs autonomously except for: Cloudflare account and product activation (Workers Paid, Email Service onboarding); DNS and Email Routing dashboard steps; production-destructive or data-restore actions;
customer owner and team information; access to external repositories (e.g. `example-laravel`); CSV exports of existing client data; registering `PLATFORM_DOMAIN`. The lead batches these requests at the milestone where they are first needed.

### 0.11 Reference repositories
Behavior references are cloned read-only next to the product repository, never inside it, so they are never committed, linted, scanned by `check:brand` or imported.
```text
crm/                         workspace: ~/projects/crm-workspace
├─ ops-platform/             the product repository (this spec)
└─ references/               study-only clones (§3 constraint 1: read, never copy)
```
```bash
mkdir -p ../references && cd ../references
git clone --depth 1 https://github.com/frappe/crm.git frappe-crm                 # AGPL-3.0: behavior reference
git clone --depth 1 https://github.com/twentyhq/twenty.git twenty                 # AGPL + Enterprise files: never open files marked Enterprise for reuse
git clone --depth 1 https://github.com/hcengineering/platform.git huly            # EPL-2.0: behavior reference
git clone --depth 1 https://github.com/makeplane/plane.git plane                  # AGPL-3.0: behavior reference
git clone --depth 1 https://github.com/cortezaproject/corteza.git corteza         # Apache-2.0: patterns may be reused with notice
git clone --depth 1 https://github.com/payloadcms/payload.git payload             # MIT: foundation source and templates/with-cloudflare-d1
git clone --depth 1 --filter=blob:none --sparse https://github.com/odoo/odoo.git odoo && git -C odoo sparse-checkout set addons/crm addons/project   # LGPL/GPL mix: process reference only
```
`references/README.md` (written by the lead) lists each clone's commit, license and allowed use. Workers may read any reference; code reuse beyond permissive licenses triggers §0.3.

---

## 1. Goals / non-goals
**Goals:** replace spreadsheets, email inboxes and paid seat-based tools for service businesses; isolated per-client deploys;
runtime white-label; lead intake from existing websites; inbound + outbound email on records; strict code quality.
**Non-goals:** shared-row multitenancy (never without ADR); billing/invoicing (never in core); native apps
(never, responsive web only); runtime custom entity types (Phase 4+); telephony/WhatsApp (Phase 4); clinical/medical records (never without privacy ADR).

---

## 2. Decision register (defaults; override only via ADR)
| ID | Decision | Value |
|---|---|---|
| D-01 | Foundation | Payload 3 + Next.js 16 via OpenNext on Cloudflare Workers; D1; R2 |
| D-02 | Fallback (only on spike FALLBACK) | Vite React SPA + Hono + Better Auth + Drizzle on D1/R2 (versions pinned at fallback time, same gates) |
| D-03 | Tenancy | One Worker + one D1 + one R2 bucket + one settings global per tenant. No shared rows |
| D-04 | Repo codename / package scope | Repo `ops-platform`; workspace scope `@ops/*` (private, never published). No brand in code |
| D-05 | Default product name when `settings.appName` is empty | `Workspace` |
| D-06 | Platform domain | Neutral domain owned by the platform operator on Cloudflare DNS, placeholder `PLATFORM_DOMAIN` until registered (PLATFORM_DOMAIN registered by the platform operator is a Phase 1 prerequisite, §20.1); default tenant host `<slug>.<PLATFORM_DOMAIN>`. **Must not contain any customer name** |
| D-07 | Tenant hosting | Every tenant, including the first customer (`example`), is platform-hosted at `<slug>.<PLATFORM_DOMAIN>` in the platform operator's Cloudflare account; customer-owned domains follow D-49 |
| D-08 | IDs | Payload-generated UUID strings (`idType: 'uuid'`; documented values are `'number' \| 'uuid'`; the UUID version is adapter-defined, so code never relies on id ordering). Non-persisted ids (events, idempotency) use `crypto.randomUUID()` |
| D-09 | Time | Domain timestamps stored as UTC epoch ms integers; displayed in the tenant timezone via `@date-fns/tz` |
| D-10 | Money | Integer minor units + ISO 4217 code |
| D-11 | Data fetching | React Server Components for reads; Server Actions for mutations; React `useOptimistic` for board and inline edits. **No TanStack Query** |
| D-12 | Forms | React 19 `useActionState` + shared zod schemas. **No react-hook-form** |
| D-13 | URL state | `nuqs` |
| D-14 | Tables | TanStack Table v9 (`useTable` + `tableFeatures`, as in the shadcn data-table guide) |
| D-15 | Drag and drop | `@atlaskit/pragmatic-drag-and-drop` + hitbox (Apache-2.0) |
| D-16 | Gantt | `@svar-ui/react-gantt` MIT edition only; no PRO features |
| D-17 | UI kit | shadcn CLI 4.21.0, Base UI primitives (default), base color `neutral`, Tailwind 4, `lucide-react` icons |
| D-18 | Fonts | Geist + Geist Mono via `next/font/google` (self-hosted at build) |
| D-19 | Theme | `next-themes`, default `system`, light/dark |
| D-20 | i18n | `next-intl`; Phase 1 ships `en` only; other locale catalogs (e.g. `es`) are added when a tenant needs them (D-48); terminology overrides are message variables |
| D-21 | Charts | None; dashboard uses CSS bars |
| D-22 | Rich text | Phases 1–2: plain text with a markdown-lite renderer (bold, italic, links, lists; own ≤ 80-line renderer that escapes HTML); Phase 3 ADR for rich text |
| D-23 | Outbound email | Cloudflare Email Service `send_email` binding behind `MailSender` port; Resend via plain `fetch` as fallback (`MAIL_TRANSPORT=resend`); `ConsoleMailSender` in development |
| D-24 | Inbound email | Cloudflare Email Routing → Worker `email()` handler → internal route → `mail` module; parsed with `postal-mime` (§14.4) |
| D-25 | Email templates | Pure TS functions returning `{ subject, html, text }`; no React Email |
| D-26 | Cron | One trigger per tenant Worker `*/15 * * * *`; a dispatcher picks due jobs by time window; idempotent `jobRuns` |
| D-27 | Roles | `owner`, `manager`, `staff` (§9.10) |
| D-28 | Stage categories | `backlog \| open \| active \| waiting \| done_success \| done_failure \| cancelled` |
| D-29 | Board ordering | Fractional-index `rank` strings from `@ops/kernel` (no dependency), ordered by `(rank, id)`; moves write only the moved record; rebalancing is a separate conditional operation (§8) |
| D-30 | Our code's license | **MIT** ([ADR-0003](adr/0003-licence.md)) |
| D-31 | Package manager / runtime | pnpm 10.34.5 (`packageManager: "pnpm@10.34.5"`), Node 22 LTS |
| D-32 | Monorepo tooling | pnpm workspaces only. **No Turborepo/Nx** |
| D-33 | Stalled threshold | 14 days without a stage change |
| D-34 | Page size | 50 rows, server pagination |
| D-35 | Notification poll | Unread count every 60 s |
| D-36 | Unit of work on D1 | **Filled by M1**: Payload DB transaction if the spike proves it; else ordered writes with idempotency keys |
| D-37 | Invitations | invitation expiry default 7 days; token 32 random bytes, stored as SHA-256 hash |
| D-38 | Sessions & lockout | Payload `tokenExpiration` 604800 s (7 days), `maxLoginAttempts` 5, `lockTime` 600000 ms, cookies `Secure; HttpOnly; SameSite=Lax` |
| D-39 | Timezone | tenant timezone only (no per-user timezone in Phase 1) |
| D-40 | Inbound routing | Custom-domain tenants: Email Routing subdomain `in.<host>` → tenant Worker. Platform-domain tenants: shared `in.<PLATFORM_DOMAIN>` → `ops-mail-router` Worker (zone limit: 30 Email Routing + Sending domains per zone) |
| D-41 | Platform sender | Single onboarded sending subdomain `notify.<PLATFORM_DOMAIN>`, address `no-reply@notify.<PLATFORM_DOMAIN>` |
| D-42 | Rate limiting | Workers `ratelimits` bindings (permissive, per location) + Payload lockout + Turnstile + dedupe |
| D-43 | Mobile board | Drag disabled when the device has no fine pointer (`any-pointer: fine`); stage change via card menu |
| D-44 | Search | Case-insensitive `LIKE` per record type (§12.2); FTS5 deferred to a Phase 3 ADR |
| D-45 | Import | `@payloadcms/plugin-import-export` in Payload admin (synchronous mode); no custom CSV parser |
| D-46 | Password policy | 12–128 characters, must not equal the email; enforced on every set-password path (§12) |
| D-47 | Event delivery | In-process `EventBus` after commit with error logging; missed side effects are repaired by idempotent reconciliation jobs (e.g. notifications derived from recent activity); no durable outbox unless dropped events are observed in production |
| D-48 | Generality | The product is tenant- and vertical-agnostic from onboarding: every template in §18 is selectable and applies terminology, workflows, fields, modules, and starter views idempotently. Tenant branding and locale remain configuration, not source-code forks |
| D-49 | Custom tenant domains | Phase 2, when a customer asks: Cloudflare for SaaS custom hostnames on the `PLATFORM_DOMAIN` zone (100 included, then $0.10 each); the customer CNAMEs its hostname to `tenants.<PLATFORM_DOMAIN>`; an `ops-edge-router` Worker on route `*/*` forwards by `request.cf.hostMetadata.slug` to the tenant Worker through a service binding; email still uses the platform sender with the tenant display name |
| D-50 | Platform operator | Owns the Cloudflare account, GitHub organization, `PLATFORM_DOMAIN`, Email Service domains and all secrets. Customers are tenants: their owners and managers are users inside their own instance and never receive platform credentials |
| D-51 | Task due dates | A due date is a calendar date: stored as 00:00 UTC of that date and shown as that date in every time zone (the exception to D-09's display rule). "Today" is today's date in the tenant timezone; a task is overdue when its date is before today and due today when it equals it. `packages/modules/work/src/domain/due-dates.ts` owns the comparison. |
| D-52 | Password length | Supersedes D-46's 12-character minimum: passwords are 8 to 128 characters, must not equal or contain the account email name, and retain the distinct-character and common-password checks. |

---

## 3. Hard constraints
1. **License hygiene:** Twenty, Frappe CRM, Plane, Huly are behavior references only. No copying or translating their source. Dependencies must be MIT/Apache-2.0/BSD/ISC.
2. **Brand-free code:** the tokens `frappe`, `twenty`, `plane`, `huly`, and any client name must not appear in `packages/**` or `apps/**` (code, UI copy, tests). UI copy must not say "Payload". Allowed only in `tenants/**` and `docs/**`. Enforced by `pnpm check:brand`.
3. **Domain-agnostic core:** `@ops/kernel` and `@ops/platform` contain no CRM/project/vertical vocabulary (lead, deal, contact, organization, project, task, matter, inspection, patient, booking…). Enforced by `pnpm check:vocab`.
4. **Vendor-agnostic domain:** modules depend on ports only; never on Payload, Next, React, Cloudflare or D1 APIs (§5.2).
5. **Complexity gates** (§6.2) are never relaxed inline; disabling a gated rule fails CI.
6. **No bloat:** dependency allowlist (§4.3); a new runtime dependency requires an ADR with size and need; `knip` zero findings; `jscpd` ≤ 2%.
7. **Documentation** per §7 is part of the Definition of Done.
8. **Server-side authorization** on every read and mutation; UI gating is presentation only.
9. **Idempotency** for every job, intake submission, inbound email and retryable domain command.

---

## 4. Toolchain & pinned versions (verified 13 Sep 2026)

### 4.1 Runtime / framework
| Package | Version | Compatibility evidence |
|---|---|---|
| node | 22 LTS | `.nvmrc` = `22` |
| pnpm | 10.34.5 | `packageManager: "pnpm@10.34.5"`; activated with corepack |
| payload, @payloadcms/next, @payloadcms/ui, @payloadcms/db-d1-sqlite, @payloadcms/storage-r2, @payloadcms/plugin-import-export | 3.89.0 | `@payloadcms/next` peer next `>=16.2.6 <17.0.0` |
| next | 16.3.5 | `@opennextjs/cloudflare` peer next `>=16.3.3` |
| react, react-dom | 19.3.0 | next peer `^19.0.0` |
| @opennextjs/cloudflare | 1.20.6 | peer wrangler `^4.125.0` |
| wrangler | 4.131.1 | |
| typescript | **6.0.3** | typescript-eslint 8.70.0 peer `>=4.8.4 <6.1.0`; **never TypeScript 7.x** |
| graphql | ^16.8.1 | Payload peer only; GraphQL disabled |

### 4.2 UI / app libraries
| Package | Version |
|---|---|
| shadcn (CLI) | 4.21.0 |
| @base-ui/react | 1.8.0 (added by shadcn) |
| tailwindcss | 4.3.3 |
| lucide-react | 1.45.0 |
| @tanstack/react-table | 9.2.4 |
| @atlaskit/pragmatic-drag-and-drop | 3.1.0 |
| @atlaskit/pragmatic-drag-and-drop-hitbox | 2.2.0 |
| @svar-ui/react-gantt | 2.7.3 (MIT; peer react `>=18`) |
| cmdk | 1.1.1 (added by shadcn command) |
| sonner | 2.0.8 (added by shadcn) |
| next-themes | 0.4.6 |
| next-intl | 4.14.4 |
| nuqs | 2.10.1 |
| zod | 4.6.2 |
| date-fns | 4.4.0 |
| @date-fns/tz | 1.5.0 |
| postal-mime | 3.0.0 |

### 4.3 Dependency allowlist
Runtime: everything in §4.1 and §4.2, plus internals added by the shadcn CLI (`class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css`, Base UI/cmdk/sonner).
**Banned without ADR:** state managers (redux/zustand/jotai), TanStack Query, react-hook-form, axios, lodash, moment, chart libraries, CSS-in-JS, other UI kits, ORMs beyond Payload's, Turborepo/Nx, React Email, `@payloadcms/email-resend` (fetch adapter instead), `@vercel/og`/`ImageResponse` (bundle weight), CSV parsers, faker, msw, `@testing-library/*`, jsdom/happy-dom.

### 4.4 Dev tooling
| Package | Version |
|---|---|
| eslint | 10.10.0 |
| typescript-eslint | 8.70.0 |
| eslint-plugin-sonarjs | 4.2.0 |
| eslint-plugin-boundaries | 7.2.0 (rule `boundaries/dependencies`, settings `boundaries/elements`) |
| dependency-cruiser | 18.2.0 |
| knip | 6.35.1 |
| jscpd | 5.2.0 |
| prettier | 3.9.6 |
| vitest, @vitest/coverage-v8 | 4.1.11 (`@cloudflare/vitest-pool-workers@0.22.0` peer vitest `^4.1.0`; vitest 5 is incompatible) |
| @cloudflare/vitest-pool-workers | 0.22.0 |
| @playwright/test | 1.63.0 |
| @axe-core/playwright | 4.13.0 |
| @cloudflare/workers-types | 5.20260911.1 |
| @types/react | 19.3.0 |
| @types/node | 22.20.2 |
| tsx | 4.23.13 |
Install with exact versions only (`pnpm add -E`). `.npmrc`: `save-exact=true`, `strict-peer-dependencies=true`, `auto-install-peers=false`.

---

## 5. Repository layout & architecture

### 5.1 Tree
```
ops-platform/
├─ apps/
│  ├─ web/                          # composition root ONLY: Next.js + Payload + OpenNext + Worker entry
│  │  ├─ worker.ts                  # fetch (OpenNext) + scheduled + email handlers (§13)
│  │  ├─ wrangler.jsonc             # generated by scripts/gen-wrangler.ts (§19.2)
│  │  ├─ open-next.config.ts
│  │  ├─ next.config.ts
│  │  ├─ .dev.vars.example
│  │  └─ src/
│  │     ├─ payload.config.ts       # assembles collections from @ops/adapter-payload
│  │     ├─ payload-types.ts        # generated
│  │     ├─ migrations/             # generated by payload migrate:create
│  │     ├─ server/http-policy.ts   # security headers + blocked Payload auth routes (§12), applied by worker.ts
│  │     ├─ app/
│  │     │  ├─ (auth)/login | forgot-password | reset-password | invite/[token]
│  │     │  ├─ (app)/layout.tsx     # AppShell + brand tokens
│  │     │  ├─ (app)/…              # routes in §17
│  │     │  ├─ (payload)/admin/[[...segments]]
│  │     │  └─ api/v1/…             # route handlers in §12
│  │     ├─ server/
│  │     │  ├─ container.ts         # wires ports → adapters per request
│  │     │  ├─ session.ts           # current actor from Payload auth
│  │     │  ├─ actions/<module>/<command>.ts
│  │     │  └─ queries/<module>/<query>.ts
│  │     ├─ i18n/{request.ts, messages/en.json, messages/es.json}
│  │     └─ styles/globals.css
│  └─ mail-router/                  # platform-domain inbound email router Worker (§14.4); plain Worker, one file ≤ 60 lines
├─ packages/
│  ├─ kernel/        @ops/kernel               # §8
│  ├─ platform/      @ops/platform             # §9 domain-agnostic building blocks
│  ├─ modules/
│  │  ├─ crm/        @ops/module-crm           # §10.1
│  │  ├─ work/       @ops/module-work          # §10.2
│  │  ├─ intake/     @ops/module-intake        # §10.3
│  │  └─ mail/       @ops/module-mail          # §10.4
│  ├─ adapters/
│  │  ├─ payload/    @ops/adapter-payload      # §11 collections, repositories, access, hooks
│  │  └─ cloudflare/ @ops/adapter-cloudflare   # Email Service, Turnstile, rate limits, R2 streams, cron + inbound bridges
│  ├─ ui/            @ops/ui                   # §15 shadcn (vendored under src/components/ui) + composites
│  └─ templates/     @ops/templates            # §18
├─ tenants/<slug>.jsonc                        # §19.1 (only place client names may appear besides docs)
├─ scripts/  provision-tenant.ts  deploy-tenants.ts  smoke-tenant.ts  gen-wrangler.ts  seed-dev.ts  reset-local-db.ts
│            check-brand.ts  check-vocab.ts  check-disables.ts  check-docs.ts  check-size.ts
├─ tooling/  tsconfig/base.json  eslint/rules.js  depcruise/.dependency-cruiser.cjs  knip/knip.json  jscpd/.jscpd.json
├─ docs/     (§7)
├─ AGENTS.md  .claude/skills/   agent guidance and task skills (§26)
├─ eslint.config.js  vitest.config.ts  playwright.config.ts  pnpm-workspace.yaml  package.json  .npmrc  .nvmrc  .prettierrc.json
└─ .github/workflows/  ci.yml  deploy.yml
```

### 5.2 Layer rules (eslint-plugin-boundaries + dependency-cruiser, both enforced)
| Layer | May import | Must not import |
|---|---|---|
| kernel | zod | every other workspace package |
| platform | kernel | modules, adapters, ui, templates, apps; payload, next, react, cloudflare APIs |
| modules/* | kernel, platform | other modules, adapters, ui, apps; payload, next, react, cloudflare APIs |
| adapters/payload | kernel, platform, modules, payload | ui, apps |
| adapters/cloudflare | kernel, platform, modules | payload, ui, apps |
| ui | kernel (type-only), react, shadcn dependencies | platform/modules/adapters at runtime, payload |
| templates | kernel, platform (types and zod schemas) | modules runtime, adapters, ui |
| apps/web | all packages | — |
| apps/mail-router | nothing (Workers runtime only) | everything |
Cross-module interaction only via platform `DomainEvent`s or platform ports. Circular dependencies fail CI.

### 5.3 Module anatomy (identical for every module)
```
src/
  domain/     entities, value objects, invariants and validators (pure)
  commands/   one file per use case; export execute(deps, input): Promise<Result<Output, DomainError>>
  queries/    read-model specs (pure builders of FilterNode/SortSpec)
  ports/      interfaces required by the module
  events/     emitted event types
  schema/     zod input schemas (shared with Server Actions)
  index.ts    public API; every export documented in README
test/         unit tests mirroring src/
README.md     §7.3
```

---

## 6. Code quality gates

### 6.1 TypeScript
`tooling/tsconfig/base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2023", "lib": ["ES2023", "DOM"], "module": "ESNext", "moduleResolution": "bundler",
    "strict": true, "noUncheckedIndexedAccess": true, "exactOptionalPropertyTypes": true, "noImplicitOverride": true,
    "noPropertyAccessFromIndexSignature": true, "useUnknownInCatchVariables": true, "verbatimModuleSyntax": true,
    "isolatedModules": true, "skipLibCheck": true, "declaration": false, "noEmit": true, "jsx": "preserve"
  }
}
```
No `any`, no non-null `!`, no `enum` (use `as const`), no default exports except files that Next/Payload/Workers require.

### 6.2 ESLint gated rules
| Rule | `.ts` | `.tsx` |
|---|---|---|
| `complexity` (cyclomatic) | 8 | 8 |
| `sonarjs/cognitive-complexity` | 10 | 10 |
| `max-depth` | 3 | 3 |
| `max-params` | 3 | 2 |
| `max-lines-per-function` (skip blank + comments) | 40 | 80 |
| `max-lines` (skip blank + comments) | 250 | 250 |
| `max-nested-callbacks` | 3 | 3 |
| `max-statements` | 15 | 20 |
| `no-else-return`, `no-nested-ternary`, `eqeqeq`, `prefer-const` | error | error |
| `@typescript-eslint/no-explicit-any`, `no-non-null-assertion`, `switch-exhaustiveness-check`, `no-floating-promises`, `consistent-type-imports` | error | error |
| `sonarjs/no-duplicate-string` (threshold 4), `sonarjs/no-identical-functions` | error | error |
Only exception: `packages/adapters/payload/src/collections/**` may have `max-lines` 300 (declarative configs). The vendored shadcn directory `packages/ui/src/components/ui/**` is excluded from gated rules, `jscpd` and `knip` exports, and may only change per §15.1.

### 6.3 Architecture
dependency-cruiser rules mirror §5.2 plus `no-circular`, `no-orphans` (except entry files), `not-to-dev-dep` from runtime code.

### 6.4 Dead code & duplication
`knip`: zero unused files, exports and dependencies. `jscpd`: threshold 2%, min tokens 60.

### 6.5 Custom checks (each script ≤ 80 lines, unit-tested)
- `check:brand`: case-insensitive forbidden tokens (§3, constraint 2) outside `tenants/**`, `docs/**`, `scripts/check-brand.ts`; also runs on `apps/web/.open-next/**` build output in CI.
- `check:vocab`: forbidden vertical vocabulary in `packages/kernel/**` and `packages/platform/**`.
- `check:disables`: fails on `eslint-disable` comments naming a gated rule unless the directive includes a concise `-- reason` explaining the intentional exception.
- `check:docs`: every package has a README with Purpose and Public API sections; exported functions of `kernel`, `platform` and `modules/*` have TSDoc.
- `check:size`: records the OpenNext Worker bundle size in `docs/reports/size.json`; fails on > 20% growth versus `main` without an ADR reference in the PR.

### 6.6 `pnpm verify` (full, run by the lead after each wave) and `pnpm verify:fast` (per WP)
`verify:fast` = `format:check` → `typecheck` → `lint` → `vitest run --changed`; no build. Full order:
`format:check` → `typecheck` → `lint` → `depcruise` → `knip` → `jscpd` → `check:brand` → `check:vocab` → `check:disables` → `check:docs` → `test` (unit + integration with coverage) → `build` → `size`.
Coverage (lines/branches): kernel 95/90, platform 90/85, modules 90/85, adapters 75/65, ui 60/50 (pure logic in `packages/ui/src/lib/**` only; component behavior is covered by Playwright).

### 6.7 Git
Conventional Commits (`feat(crm): …`); generated files committed only for Payload migrations and `payload-types.ts`.

### 6.8 Config skeletons (create exactly, then extend only as needed)
`pnpm-workspace.yaml`:
```yaml
packages:
  - apps/*
  - packages/*
  - packages/modules/*
  - packages/adapters/*
```
Root `package.json`:
```json
{
  "name": "ops-platform", "private": true, "license": "MIT", "type": "module",
  "packageManager": "pnpm@10.34.5", "engines": { "node": ">=22 <23" },
  "scripts": {
    "dev": "pnpm --filter web dev",
    "preview": "pnpm --filter web preview",
    "build": "pnpm --filter web build",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "typecheck": "pnpm -r --parallel exec tsc --noEmit",
    "lint": "eslint . --max-warnings 0",
    "depcruise": "depcruise apps packages --config tooling/depcruise/.dependency-cruiser.cjs",
    "knip": "knip --config tooling/knip/knip.json",
    "jscpd": "jscpd --config tooling/jscpd/.jscpd.json .",
    "check:brand": "tsx scripts/check-brand.ts",
    "check:vocab": "tsx scripts/check-vocab.ts",
    "check:disables": "tsx scripts/check-disables.ts",
    "check:docs": "tsx scripts/check-docs.ts",
    "test": "vitest run --coverage",
    "test:e2e": "playwright test",
    "size": "tsx scripts/check-size.ts",
    "seed:dev": "tsx scripts/seed-dev.ts",
    "db:reset:local": "tsx scripts/reset-local-db.ts",
    "tenant:provision": "tsx scripts/provision-tenant.ts",
    "tenant:smoke": "tsx scripts/smoke-tenant.ts",
    "tenants:deploy": "tsx scripts/deploy-tenants.ts",
    "verify:fast": "pnpm format:check && pnpm typecheck && pnpm lint && vitest run --changed",
    "verify": "pnpm format:check && pnpm typecheck && pnpm lint && pnpm depcruise && pnpm knip && pnpm jscpd && pnpm check:brand && pnpm check:vocab && pnpm check:disables && pnpm check:docs && pnpm test && pnpm build && pnpm size"
  }
}
```
`eslint.config.js`:
```js
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'
import sonarjs from 'eslint-plugin-sonarjs'
import boundaries from 'eslint-plugin-boundaries'
import { gatedRules, tsxOverrides, boundaryElements, boundaryRules } from './tooling/eslint/rules.js'

export default defineConfig(
  { ignores: ['**/.open-next/**', '**/.next/**', '**/dist/**', 'apps/web/src/payload-types.ts', 'apps/web/src/migrations/**', 'packages/ui/src/components/ui/**'] },
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  sonarjs.configs.recommended,
  { languageOptions: { parserOptions: { projectService: true } } },
  { plugins: { boundaries }, settings: { 'boundaries/elements': boundaryElements }, rules: { ...gatedRules, ...boundaryRules } },
  { files: ['**/*.tsx'], rules: tsxOverrides },
  { files: ['packages/adapters/payload/src/collections/**'], rules: { 'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }] } },
)
```
`tooling/eslint/rules.js` exports `gatedRules` (the §6.2 `.ts` column), `tsxOverrides` (the `.tsx` differences), `boundaryElements`
(`kernel: packages/kernel`, `platform: packages/platform`, `module: packages/modules/*` capture `module`, `adapter: packages/adapters/*` capture `adapter`,
`ui: packages/ui`, `templates: packages/templates`, `app: apps/*`) and `boundaryRules` = `{ 'boundaries/dependencies': ['error', { default: 'disallow', rules: <§5.2 as allow lists> }] }`.
If the v7.2.0 options schema differs, keep dependency-cruiser as the authority and record the adjustment in the decision register.

`tooling/depcruise/.dependency-cruiser.cjs`:
```js
const infra = 'node_modules/(payload|@payloadcms|next|react|react-dom|@opennextjs|wrangler)'
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'kernel-isolated', severity: 'error', from: { path: '^packages/kernel' }, to: { path: '^(packages/(platform|modules|adapters|ui|templates)|apps)' } },
    { name: 'platform-no-upward', severity: 'error', from: { path: '^packages/platform' }, to: { path: `^(packages/(modules|adapters|ui|templates)|apps)|${infra}` } },
    { name: 'modules-no-cross', severity: 'error', from: { path: '^packages/modules/([^/]+)/' }, to: { path: '^packages/modules/', pathNot: '^packages/modules/$1/' } },
    { name: 'modules-no-infra', severity: 'error', from: { path: '^packages/modules' }, to: { path: `^(packages/(adapters|ui)|apps)|${infra}` } },
    { name: 'cf-adapter-no-payload', severity: 'error', from: { path: '^packages/adapters/cloudflare' }, to: { path: '^(packages/(adapters/payload|ui)|apps)|node_modules/(payload|@payloadcms)' } },
    { name: 'ui-no-domain-runtime', severity: 'error', from: { path: '^packages/ui' }, to: { path: '^packages/(platform|modules|adapters)|node_modules/(payload|@payloadcms)', dependencyTypesNot: ['type-only'] } },
    { name: 'no-dev-deps-in-runtime', severity: 'error', from: { path: '^(packages|apps)/.*/src', pathNot: '\\.test\\.ts$' }, to: { dependencyTypes: ['npm-dev'] } },
  ],
  options: { doNotFollow: { path: 'node_modules' }, tsPreCompilationDeps: true, tsConfig: { fileName: 'tsconfig.json' } },
}
```
`tooling/knip/knip.json`:
```json
{
  "workspaces": {
    ".": { "entry": ["scripts/*.ts"] },
    "apps/web": { "entry": ["worker.ts", "src/payload.config.ts", "src/server/http-policy.ts", "src/app/**/*.{ts,tsx}"], "ignore": ["src/payload-types.ts", "src/migrations/**"] },
    "apps/mail-router": { "entry": ["src/index.ts"] },
    "packages/*": { "entry": ["src/index.ts"] },
    "packages/modules/*": { "entry": ["src/index.ts"] },
    "packages/adapters/*": { "entry": ["src/index.ts"] }
  },
  "ignore": ["packages/ui/src/components/ui/**"]
}
```
`tooling/jscpd/.jscpd.json`:
```json
{ "threshold": 2, "minTokens": 60, "reporters": ["console"], "gitignore": true,
  "ignore": ["**/test/**", "**/*.test.ts", "packages/templates/**", "packages/ui/src/components/ui/**", "apps/web/src/migrations/**", "apps/web/src/payload-types.ts", "**/.open-next/**", "**/.next/**"] }
```
`vitest.config.ts`: `test.projects` = kernel, platform, modules/*, templates, ui (`environment: 'node'`); adapters/payload integration uses `@cloudflare/vitest-pool-workers` with the web app's wrangler config and local D1.

`apps/web/.dev.vars.example` (copy to `.dev.vars`, never commit `.dev.vars`):
```
PAYLOAD_SECRET=dev-only-replace-with-32-random-bytes
INTERNAL_SECRET=dev-internal-secret
TENANT_SECRET=dev-tenant-secret
TURNSTILE_SECRET=1x0000000000000000000000000000000AA
TURNSTILE_HOSTNAMES=localhost
MAIL_TRANSPORT=console
APP_ORIGIN=http://localhost:3000
TENANT_SLUG=dev
INBOUND_DOMAIN=in.localhost
```
(`1x0000000000000000000000000000000AA` is Turnstile's always-pass test secret; production uses real secrets only.)

### 6.9 Local development & seed data
- `pnpm dev`: Next dev server with Cloudflare bindings emulated locally (use the dev binding setup shipped by the `with-cloudflare-d1` template; keep it).
- `pnpm preview`: `opennextjs-cloudflare build && opennextjs-cloudflare preview` (real workerd runtime). Cron locally: `curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"`.
- Inbound email locally: `curl -X POST http://localhost:3000/api/v1/internal/email/inbound -H "x-internal-secret: dev-internal-secret" -H "x-envelope-from: …" -H "x-envelope-to: …" --data-binary @fixtures/email/reply.eml`.
- `pnpm db:reset:local`: deletes the local D1 state directory under `.wrangler/state` and re-runs `payload migrate`.
- `pnpm seed:dev` (Local API against local D1, idempotent by email/name):
  settings `appName "Demo Agency"`, timezone `Asia/Kolkata`, locale `en`, currency `INR`, template `agency`;
  users (all with the local development password `DEV_PASSWORD` from `scripts/seed/data.ts`): `owner@example.test` (owner), `manager@example.test` (manager), `staff1@example.test`, `staff2@example.test` (staff, report to manager);
  groups `Design` (staff1), `Development` (staff2); 10 fictional organizations, 6 contacts, 5 leads, 5 deals, 14 projects and 24 tasks,
  with due dates relative to now and prefilled notify/inbound settings for the confirmed tenant.
  Fixtures live in `scripts/fixtures/*.ts`; the `example.test` domain only.

---

## 7. Documentation standards (part of Definition of Done)
### 7.1 Required docs
```
docs/
  spec.md                          this file, committed verbatim in M0
  architecture.md                  layers, request lifecycle, tenancy, email flows (mermaid diagrams)
  decisions/decision-register.md   §2, kept current
  decisions/open-questions.md
  adr/0001-foundation.md 0002-tenancy.md 0003-code-license.md (open) 0004-product-api-and-verification.md NNNN-<title>.md
  backlog/code-health.md ux.md     open code-health, tooling and UX findings, deleted as they are fixed
  roadmap.md                       the order of open work, in waves; every open finding in exactly one wave
  plans/                           per-wave task lists with owned files and gates
  design/                          proposals awaiting a decision (self-serve-saas.md)
  runbooks/provision-tenant.md deploy.md rollback.md onboarding-customer.md incident.md
  history.md                       condensed build history per milestone
  reports/size.json                written by check:size
  ux/                              UX reference contract and parity backlog
```
### 7.2 ADR template
`# ADR-NNNN: Title` · Status (proposed | accepted | superseded) · Date · Context · Decision · Consequences · Alternatives considered.
### 7.3 Package README headings (checked)
`## Purpose` · `## Public API`; modules also add `## Ports` and `## Invariants`.
### 7.4 Comments
TSDoc on every exported symbol (one-sentence purpose, non-obvious `@param`, error codes under `@returns`). Inline comments explain *why*,
never *what*. No commented-out code. No TODO without a `Q-<n>` reference.
### 7.5 No-bloat docs
Docs describe current behavior only; outdated sections are deleted in the same PR; link instead of duplicating.

---

## 8. Kernel (`@ops/kernel`)
| Export | Contract |
|---|---|
| `Result<T, E>`, `ok()`, `err()`, `isOk()` | Discriminated union; no exceptions cross layer boundaries |
| `DomainError` | `{ code: ErrorCode; message: string; details?: Record<string, unknown> }` |
| `ErrorCode` | `VALIDATION`, `UNAUTHORIZED`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, `ALREADY_DONE`, `RATE_LIMITED`, `UNAVAILABLE`, `INTERNAL` (HTTP/UI mapping §12.1) |
| `Id` (branded string), `newId()` | `newId()` = `crypto.randomUUID()` for non-persisted ids; persisted ids come from Payload (D-08) |
| `Clock` port `{ now(): number }` | `systemClock`, `fixedClock(ms)` |
| `Logger` port `{ debug, info, warn, error }(msg: string, fields?: Record<string, unknown>)` | JSON console adapter in apps; `redact()` removes keys `password`, `token`, `cookie`, `authorization`, `secret`, `payload`, `body`, `html`, `text` |
| `rankBetween(before?: string, after?: string): string`; `rebalance(count: number): string[]` | Fractional index over base-62. A move writes only the moved record (new rank between its neighbours, guarded by `expectedUpdatedAt`); lists are ordered by `(rank, id)` so equal ranks from concurrent moves stay stable. When a new rank would exceed 32 characters the move still succeeds and triggers `rebalanceColumn`, a separate operation that rewrites ranks with per-row conditional updates (matching `id` and previous `rank`) and retries rows that changed |
| `Page<T>` `{ items; total; page; pageSize }`, `PageRequest` | page ≥ 1, pageSize ≤ 100 |
| `FilterNode` | `{ and: FilterNode[] }` · `{ or: FilterNode[] }` · `{ field; op: eq \| neq \| in \| nin \| contains \| like \| gt \| gte \| lt \| lte \| exists; value }` |
| `SortSpec` | `{ field; direction: 'asc' \| 'desc' }[]` |
| `Money` | `{ amountMinor: number; currency: string }`; `formatMoney(money, locale)` via `Intl.NumberFormat` |
| `zonedDayWindow(timeZone, ms)` | `{ start, end }` epoch ms of the local day |
| `hexToOklch(hex)`, `contrastRatio(a, b)` | brand token helpers |
| `DomainEvent<TType, TPayload>` | `{ id; type; occurredAt; actorId; payload }` |

---

## 9. Platform building blocks (`@ops/platform`, domain-agnostic)
All blocks operate on `RecordRef = { type: string; id: Id }` and registered record types.

### 9.1 Record registry
`RecordTypeDefinition { type; labelKey; titleField; ownerField?; assigneesField?; groupField?; workflowField?; stageField?; searchFields: string[]; trackedFields: string[]; scopeExtensions?: ScopeExtension[] }`.
Modules register their types at startup; activity, comments, attachments, views, search and permissions work only through the registry.

### 9.2 Terminology
`TerminologyOverrides = Record<recordType, { singular: string; plural: string }>`; `resolveLabel(type, count, overrides, t)`.
UI never hardcodes entity names; it uses message keys `entity.<type>.singular|plural` with overrides injected as variables.

### 9.3 Field definitions & custom data
`FieldDefinition { id; recordType; key /^[a-z][a-zA-Z0-9]{1,39}$/; label; type; required; options?: string[]; position; visibility: 'all' | 'manager_up'; sensitive: boolean }`.
Types: `text | longText | number | currency | date | select | multiSelect | checkbox | url | email | phone | user`.
`buildCustomDataSchema(defs)` → zod schema; `validateCustomData(defs, data)` → Result (unknown keys rejected). ≤ 60 definitions per record type.
Deleting a definition hides it; stored values remain. Phase 1: custom fields are displayed, edited and validated, not filtered or sorted (Phase 3 ADR).

### 9.4 Workflows & stages
```
Workflow { id; recordType; name; stages: Stage[]; defaultStageId; transitions: 'any' }      // Phase 1 allows any → any
Stage    { id; name; category: StageCategory; color: StageColor; position; probability?: number /* 0..100 */ }
StageCategory = backlog | open | active | waiting | done_success | done_failure | cancelled
StageColor    = gray | blue | green | amber | red | violet | teal | pink
isTerminal(stage) = category ∈ { done_success, done_failure, cancelled }
```
Invariants: ≥ 1 non-terminal stage; exactly one default (non-terminal); unique names within a workflow; ≤ 20 stages; deleting a stage requires `moveRecordsToStageId`.
**`changeStage(deps, { record: RecordRef; toStageId; expectedUpdatedAt: number; reason?: string })`**
1 load record (NOT_FOUND) → 2 authorize `update` (FORBIDDEN) → 3 compare `updatedAt` with `expectedUpdatedAt` (CONFLICT) → 4 same stage → ok, no writes →
5 run module stage hooks (e.g. lost reason required) → 6 duration = now − `stageEnteredAt` → 7 unit of work: record `stageId` + `stageEnteredAt`,
`StageTransition`, activity `stage.changed` → 8 emit `stage.changed`. Returns the updated record.
`StageTransition { id; record: RecordRef; workflowId; fromStageId; toStageId; fromCategory; toCategory; changedBy; changedAt; durationMs }`.

### 9.5 Activity
`ActivityEntry { id; record: RecordRef; verb; actorId: Id | null; data: JSON (≤ 8 KB); occurredAt }`.
Verbs: `record.created | field.changed | stage.changed | assignment.changed | comment.added | mention.added | attachment.added | attachment.downloaded | email.sent | email.received | relation.linked | record.converted`.
`diffFields(before, after, trackedFields)` emits `field.changed` only for tracked fields. Append-only; no update or delete path.

### 9.6 Comments & mentions
`Comment { id; record; authorId; body (≤ 10,000 chars, markdown-lite); mentions: Id[]; createdAt; editedAt?; deletedAt? }`.
Composer inserts mention tokens `@[Display Name](userId)`; `parseMentions(body)` extracts ids. Author may edit within 24 h. Delete: author or manager_up; soft delete replaces the body with an i18n "deleted" marker.

### 9.7 Attachments
`Attachment { id; record; fileKey; fileName; mime; sizeBytes; uploadedBy; createdAt }`. Max 25 MB. Mime allowlist: pdf, png, jpeg, webp, gif, txt, csv, docx, xlsx, pptx, zip.
R2 key: `attachments/<recordType>/<recordId>/<attachmentId>/<sanitizedFileName>` (NFKD, `[^a-zA-Z0-9._-]` → `-`, ≤ 120 chars).
Downloads are streamed by the Worker from the R2 binding **after** authorization (`Content-Disposition: attachment`, `Cache-Control: private, no-store`); buckets are never public and no URLs are shared.
Downloads of attachments on sensitive records write activity `attachment.downloaded`.
Brand assets: `brand/logo.<ext>` and `brand/favicon.<ext>`, served publicly by `/api/v1/brand/logo` and `/api/v1/brand/favicon` (§12).

### 9.8 Notifications
`Notification { id; userId; type; record?: RecordRef; actorId?; data; dedupeKey (unique); readAt?; emailedAt?; createdAt }`.
Types: `assigned | mentioned | due_soon | overdue | digest | intake_received | email_received | invitation_accepted | stalled`.
`notify(deps, input)`: insert; unique-constraint conflict on `dedupeKey` → ok without a duplicate. Email delivery follows
`NotificationPrefs { userId; channels: Record<type, { inApp: boolean; email: boolean }>; digestLocalTime: 'HH:mm' | null }`.
Defaults: assigned, mentioned, intake_received, email_received, due_soon, overdue, stalled → in-app + email; digest → off for staff, `08:00` for owner/manager.
Task assignment notifications go to newly assigned responsible people and collaborators, excluding the actor, and link to the task. Watcher changes and unrelated task edits do not produce assignment notifications. Notification preferences and delivery deduplication apply to task creation and reassignment.

### 9.9 Views & layouts
`SavedView { id; recordType; ownerId: Id | null (null = shared); name; kind: 'table' | 'board' | 'calendar' | 'timeline'; filter: FilterNode | null; sort: SortSpec; columns: string[]; pinned: boolean; isDefault: boolean }`.
Shared views: manager_up. Personal: any user; ≤ 30 per user per record type.
`Layout { recordType; sidebarFields: string[]; quickCreateFields: string[] }` (one per record type in Phase 1).

### 9.10 Permissions (pure policy)
The member UI calls the persisted `manager` role **Admin**. It manages agency work and staff assignments across the tenant; ownership, owner-only tasks and workspace settings remain restricted to owners.
Actor: `{ id; role; groupIds; reportIds (transitive via reportsTo, depth ≤ 5); active }`. Inactive actors are FORBIDDEN everywhere.
`can(actor, action, resource)`; actions: `read | create | update | delete | assign | convert | manage_settings | manage_members | manage_workflows | manage_intake | admin_panel`.
| Capability | owner | manager | staff |
|---|---|---|---|
| read records | all | all | scoped |
| create records | yes | yes | yes |
| update records | all | all | scoped |
| delete records | yes | yes | no |
| assign others | yes | yes | on scoped records |
| convert lead | yes | yes | scoped |
| manage_members | all roles | staff only | no |
| manage_settings (general, branding, email, modules) | yes | no | no |
| manage_workflows / fields / shared views / terminology / intake | yes | yes | no |
| admin_panel (`/admin`) | yes | yes | no |
**Staff scope** `scopeFilter(actor, recordType)` = OR of: `ownerId ∈ {actor.id, ...reportIds}`; `assigneeIds contains actor.id`; `groupId ∈ actor.groupIds` (when the type has a group field);
plus registered `scopeExtensions` (work module: `project.memberIds contains actor.id` for projects and their tasks).
Sales-profile staff have access to leads only, and their lead scope is exactly owner equals actor, creator equals actor or assignee contains actor. Creator is immutable after lead creation, including when an owner or manager reassigns the lead. They have no access to deals, contacts, organizations, tasks, reports or the sales workspace. A lead created through an authenticated sales session is owned by that session actor; submitted owner identity is ignored. Owners and managers keep their existing access.
Any active tenant member may assign a task to any active tenant member when creating it or updating a task within their existing scope. This does not grant access to tasks outside that scope or allow staff to change a task's group outside their own groups. Existing owner-only visibility restrictions remain unchanged.
Task watchers may read the watched task; watching alone grants no editing, completion or assignment rights. Agent members (not human staff) may also read pool tasks: a task with no project and no group that has no responsible person or is held under a queue lease. This read-only branch is `POOL_TASK` in the task read access (`packages/adapters/payload/src/access/spike-access.ts`); owner-only tasks stay hidden, and project or group tasks still need membership. Responsible people, collaborators and the recorded assigner retain task access within their work profile. Independent project, group and administrative permissions still apply.
Adapters convert `FilterNode` → Payload `Where`, AND it into every query, and always pass `overrideAccess: false` with the user, except system jobs (explicit `SystemActor`).
Sensitive custom fields (`sensitive: true`) are readable by manager_up only.

### 9.11 Templates
`TemplateDefinition { key; version; modules; terminology; workflows (without ids); fields; views; layouts; sources; lostReasons; intakeForms?; notificationDefaults?; sensitive: boolean }` validated by zod.
`applyTemplate(deps, key)`: idempotent per `(key, version)` recorded in `settings.appliedTemplates`; creates missing items, never deletes user data.

### 9.12 Settings & branding
Settings global: `appName; logoFileKey?; faviconFileKey?; brand: { primaryHex; radius: 'sm' | 'md' | 'lg' }; timezone (IANA); locale ('en' | 'es'); currency (ISO 4217); weekStartsOn (0 | 1);
modules: { crm; work; intake; mail }; terminology; stalledDays; email: { fromName; fromAddress; senderStatus: 'unverified' | 'verified'; inboundDomain; inboundLocalPrefix?: string }; onboardedAt?; appliedTemplates: { key; version }[]`.
`brandTokens(brand)` → CSS variables; overrides only `--primary`, `--primary-foreground` (auto black/white for contrast ≥ 4.5:1), `--ring`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--radius`.

### 9.13 Unit of work & events
Port `UnitOfWork.run(fn)`; implementation per D-36. In-process `EventBus`, dispatched after commit, for cross-module reactions (e.g. `record.assigned` → notifications).

---

## 10. Domain modules

An agency tenant owns one workspace for its staff, sales and work. The tenant is the isolation boundary; the agency is the business operating inside it, not another tenant. For Acme Agency, Acme CPA, Lakeside Optics and the other managed accounts may be CRM organizations with one or more linked projects. Client work does not require a separate tenant.

The agency also owns internal work. A project may have no client organization, and a task may have no project. Acme Agency can therefore run internal projects and personal follow-up tasks alongside client projects. Staff belong to the tenant and can be assigned to client or internal projects and tasks under the scope rules in §9.10. Client names, project names and assignments are data, not application constants.

Sales belongs to the agency, not to a client project. Leads and deals have configurable, separate stage pipelines (§9.4). A lead pipeline needs intermediate stages and terminal success and closed or lost outcomes; the tenant chooses the stage names. Lead conversion marks the lead's success stage and creates a deal (§10.1). A deal's won stage records the completed sale; its lost stage records failure. Follow-up tasks may relate directly to a lead or deal without a project. A won-deal playbook may create a linked client project, but lead capture and sales follow-up do not require one.

### 10.1 CRM (`@ops/module-crm`)
Record types `organization`, `contact`, `lead`, `deal`; lookups `source`, `lostReason`.
| Type | Core fields | Tracked fields |
|---|---|---|
| organization | name (required), website, phone, email, ownerId, sourceId, customData | name, ownerId |
| contact | firstName (required), lastName, email, phone, organizationId, ownerId, customData | email, phone, organizationId, ownerId |
| lead | title (required; default "{firstName} {lastName}" or companyName), firstName, lastName, email, phone, companyName, organizationId, sourceId, ownerId, assigneeIds, workflowId, stageId, stageEnteredAt, lostReasonId, lostNote, convertedAt, convertedDealId, intakeSubmissionId, customData | stageId, ownerId, assigneeIds, email, phone |
| deal | title (required), organizationId, contactIds, primaryContactId, value (Money), expectedCloseAt, closedAt, ownerId, assigneeIds, workflowId, stageId, stageEnteredAt, sourceLeadId, lostReasonId, lostNote, customData | stageId, value, ownerId, assigneeIds, expectedCloseAt |
Invariants: entering `done_failure` requires `lostReasonId`; deals entering `done_success | done_failure` set `closedAt`, leaving clears it; a converted lead's stage cannot change.
Commands: `createOrganization`, `updateOrganization`, `createContact`, `updateContact`, `createLead`, `updateLead`, `convertLead`, `createDeal`, `updateDeal`, `markLost`. (`mergeContacts` Phase 2.)
**`convertLead(deps, { leadId; expectedUpdatedAt; organization: { existingId } | { create: { name } } | null; contact: { existingId } | { create: true }; deal: { title?; value?; workflowId? } })`**
1 authorize `convert` → 2 lead exists and `convertedAt` is null (ALREADY_DONE) → 3 `updatedAt` check (CONFLICT) → 4 resolve or create organization →
5 resolve or create contact (dedupe by email; an existing match is linked) → 6 create deal: title default lead.title, owner and assignees copied, `sourceLeadId`,
customData copies keys that exist on deal field definitions with the same type, stage = deal workflow default → 7 lead: `convertedAt`, `convertedDealId`,
stage = first `done_success` stage of the lead workflow → 8 activity `record.converted` on the lead and `record.created` (data `fromLead`) on the deal →
9 emit event. One unit of work; idempotency key `convert:<leadId>`.

### 10.2 Work (`@ops/module-work`)
| Type | Core fields | Tracked fields |
|---|---|---|
| project | name (required), organizationId, ownerId, memberIds, workflowId, stageId, stageEnteredAt, startAt, targetEndAt, description (≤ 20,000), customData | stageId, ownerId, memberIds, targetEndAt |
| task | title (required, ≤ 300), description, projectId, relatedType + relatedId, parentTaskId (depth ≤ 2), workflowId, stageId, stageEnteredAt, rank, priority (`none \| low \| medium \| high \| urgent`), assigneeIds, groupId, startAt, dueAt, completedAt, customData | stageId, assigneeIds, dueAt, priority |
| taskDependency (Phase 3) | predecessorId, successorId, type `finish_to_start`, lagMinutes | — |
Invariants: personal tasks (no project, no related record) allowed; subtasks inherit `projectId`; entering `done_success` sets `completedAt`, leaving clears it; a parent cannot enter a terminal stage while children are open (CONFLICT listing open children).
Task responsibility distinguishes one responsible person (`primaryAssigneeId`, nullable for unassigned work), `collaboratorIds` and read-only `watcherIds`. Legacy `assigneeIds` represents the responsible person and collaborators, excluding watchers. The server records `assignedById` on creation and actual responsibility changes; clients cannot supply an arbitrary assigner. Older tasks without reliable assignment provenance retain an unknown assigner. Existing imports retain their recorded responsibility metadata; other legacy assignments use their stored order.
Blocked work records `blockedReason` and an optional active member `waitingOnId`. Clearing the blocker clears its waiting-person reference. A blocker does not rewrite the workflow stage or deadline. Personal closeout offers completion, carry forward or a blocker. Carry forward moves the person's plan entry to the next workspace calendar date, stops their focus on that task and preserves the task deadline; repeated requests do not duplicate the plan entry. Plan days use UTC-midnight Unix milliseconds as identifiers for workspace calendar dates.
Commands: `createProject`, `updateProject`, `addProjectMember`, `removeProjectMember`, `createTask`, `updateTask`, `moveTask` (stage + rank), `completeTask`, `reopenTask`, `setTaskDates`.
Work queue: a person or agent claims a task under a lease (`claimedAt`, `leaseExpiresAt`, Unix ms). A task is claimable when it is not archived, owner only or blocked (`blockedReason` or `waitingOnId`), and either has no responsible person and sits in a `backlog` or `open` stage, or its lease has lapsed and it sits in a `backlog`, `open` or `active` stage. Claiming makes the caller the responsible person (with `assignees`), moves a `backlog` or `open` task to the workflow's first `active` stage with a transition and `stage.changed`, and records `task.claimed`; one conditional write decides concurrent claims, so exactly one wins. Only the holder extends the lease. The holder or an owner or manager releases it with a reason (`task.released`), which clears the responsible person, collaborators and lease and returns the task to its default stage. Completion clears the lease and records `task.completed`. The cron sweep clears lapsed leases the same way and records `task.lease_expired` once per lapse. Visibility follows §9.10, including the pool branch that only agent members get.
Query `myTasksBuckets(actor, timeZone, now)` → `{ overdue, today, next7Days, later, noDueDate }` (non-terminal stages only).

Attendance at `/attendance` records self check-in and check-out. Each session retains separate employee-reported and server-received timestamps: `reportedCheckInAt`, `submittedAt`, `reportedCheckOutAt` and `checkOutSubmittedAt`, all Unix UTC milliseconds. The authenticated session determines the employee; clients cannot supply identity or receipt timestamps. Staff see their own records; owners and managers can also view the team. Only the employee can close their own session. One open session per employee is enforced by a unique database key, and repeated checkout preserves the original receipt time. Original timestamps cannot be edited. Reported times cannot be in the future, more than 30 days old, before the previous session ended, or before the current check-in when checking out. Backdating by more than one minute requires a note. The browser displays local time. Shift schedules, automatic late/absent labels, geolocation and payroll calculations are not defined.

### 10.3 Intake (`@ops/module-intake`)
Custom forms are tenant-owned input surfaces for the agency's own sales and for managed-client intake. Owners and managers must be able to create, preview, publish, disable and edit forms without a code change. A form definition must control its questions, labels, field types, required flags, display order and validation. Each answer maps to a built-in lead field, a tenant-defined lead field, or a retained submission answer. Form settings choose the lead source, owner, assignees and notification recipients from tenant data. Every accepted submission retains its original answers and the created lead reference, even after the form definition changes. Published browser forms keep the origin, Turnstile, size and deduplication protections below.

Lead creation is the defined submission destination. An intake form can also carry questions (`formFields`); a form with questions is hosted at `/forms/<key>` and posts to the same endpoint. The field map still configures answer routing. Creating project or task records from a form requires a separate destination contract and authorization rules before implementation; those destinations are not part of the lead intake contract below.
Hosted forms may include one optional `audio` question for a call recording. File submissions use multipart transport; the ordinary JSON answer path remains available without a recording. Recordings accept MP3, M4A, WAV, OGG and WebM up to 10 MB, with MIME, extension and container-header checks. The server links the private attachment only to the lead resolved by the validated intake submission, using its active configured default owner for storage attribution. Submission retries reuse a unique attachment key and cannot replace an accepted recording with different content. A failed upload returns an error rather than a success message. Signed-in record access controls recording downloads.

`IntakeForm { id; key (slug, unique); name; active; targetRecordType: 'lead'; fieldMap: Record<incomingKey, targetField | 'custom:<key>' | 'ignore'>; allowedOrigins: string[];
requireTurnstile: boolean (forced true in production for browser submissions); serverKeyHashes: string[] (SHA-256 of per-site server keys); defaultOwnerId?; defaultAssigneeIds: Id[];
defaultSourceId?; notifyUserIds: Id[]; notifyGroupIds: Id[]; successMessage; redirectUrl?; emailAlias? (e.g. 'leads') }`.
`IntakeSubmission { id; formId; channel: 'web' | 'server' | 'email'; receivedAt; origin; ipHash (SHA-256 of IP + TENANT_SECRET); userAgent; payload (JSON ≤ 16 KB); dedupeKey; status: accepted | duplicate | rejected_spam | rejected_invalid; recordRef? }`.
Accepted base keys: `name, firstName, lastName, email, phone, company, service, subject, message, source, page`.
**`submitIntake`**: form active (else NOT_FOUND) → rate limit `RATE_LIMIT_INTAKE` key `ipHash:formKey` (RATE_LIMITED) → channel:
server if header `x-intake-key` hashes to a `serverKeyHashes` entry (skips origin + Turnstile); web requires `Origin` ∈ `allowedOrigins` and Turnstile verification:
`POST https://challenges.cloudflare.com/turnstile/v0/siteverify` form-encoded `secret`, `response` (token ≤ 2048 chars), `remoteip` (`CF-Connecting-IP`), 10 s timeout;
require `success === true` and `hostname` ∈ `TURNSTILE_HOSTNAMES`; tokens are single-use → zod validation (email or phone required) →
`dedupeKey` = SHA-256(formId + lower(email) or digits(phone) + message + local date) → duplicate → status `duplicate`, 200 →
create lead (title from name/company/subject; source from form default or `source` key), message stored as first comment by the system actor,
activity `record.created` with `data.channel`, notify `intake_received`. Payload values are never logged.

### 10.4 Mail (`@ops/module-mail`)
`EmailMessage { id; direction: 'outbound' | 'inbound'; record?: RecordRef; messageId; inReplyTo?; from; to: string[]; cc: string[]; subject; textBody (≤ 200 KB); htmlFileKey? (R2); attachmentIds: Id[]; status: queued | sent | failed | received | quarantined | pending_approval | rejected; error?; requestedBy?; decidedBy?; decidedAt?; decisionReason?; occurredAt }` (the last five apply to agent sends, §12.3).
Ports: `MailSender.send({ from, to, cc?, replyTo?, subject, html, text, headers? }) → Result<{ messageId }>`; `InboundParser.parse(raw: ArrayBuffer) → ParsedEmail`; `RecordAddressing`.
Addressing (routing in §14.4): custom-domain tenants use `<local>@<inboundDomain>`; platform-domain tenants use `<slug>--<local>@in.<PLATFORM_DOMAIN>`.
- local `r-<token>`: token = base32(HMAC-SHA256(TENANT_SECRET, `${recordType}:${recordId}`)), first 16 characters → append to the record thread.
- local `<intakeForm.emailAlias>` → intake submission with channel `email`.
- anything else → quarantined (managers review in `/settings/email`).
Outbound record emails set `Reply-To` to the record address; record-scoped notification emails do too.
Inbound acceptance: the envelope sender must match an email on the record (lead/contact/deal contacts) or an active user; otherwise quarantine. Duplicate `messageId` → ignored.
Attachments ≤ 10 MB each become Attachments. Activity `email.received`; notify record owner and assignees (`email_received`).
Commands: `sendSystemEmail` (templates §14.1), `receiveInboundEmail`, `releaseQuarantined`, `sendRecordEmail` (Phase 2 UI).

---

## 11. Persistence (Payload adapter)
Rules: every collection `timestamps: true`; `versions: false` (activity is the audit trail); collections hidden from staff in admin; `access` functions call platform `can` + `scopeFilter`;
hooks call module validators and commands only (§11.2); `defaultDepth: 0`, `maxDepth: 2`; GraphQL disabled; `idType: 'uuid'`.

| Collection slug | Record type | Indexes (besides id) |
|---|---|---|
| users | — | email unique, role, active |
| groups | — | name unique |
| invitations | — | tokenHash unique, email, status |
| settings (global) | — | — |
| fieldDefinitions | — | (recordType, key) unique |
| workflows | — | recordType |
| savedViews | — | (recordType, ownerId) |
| layouts | — | recordType unique |
| organizations | organization | name, ownerId, updatedAt |
| contacts | contact | email, organizationId, ownerId |
| leads | lead | stageId, ownerId, sourceId, createdAt, convertedAt, email |
| deals | deal | stageId, ownerId, expectedCloseAt, organizationId |
| sources, lostReasons | — | name unique |
| projects | project | stageId, ownerId, organizationId |
| tasks | task | (projectId, stageId, rank), dueAt, parentTaskId, stageId, (relatedType, relatedId) |
| stageTransitions | — | (recordType, recordId, changedAt) |
| activity | — | (recordType, recordId, occurredAt) |
| comments | — | (recordType, recordId, createdAt) |
| attachments (upload, R2) | — | (recordType, recordId) |
| notifications | — | dedupeKey unique, (userId, readAt, createdAt) |
| notificationPrefs | — | userId unique |
| intakeForms | — | key unique, emailAlias unique |
| intakeSubmissions | — | dedupeKey unique, (formId, receivedAt) |
| emailMessages | — | messageId unique, (recordType, recordId, occurredAt) |
| jobRuns | — | (job, windowStart) unique, (job, status, windowStart) |
`hasMany` relations (assignees, members, contacts) use Payload relationship fields. Polymorphic references are stored as `relatedType` (select of registered types) + `relatedId` (text) for indexability.
Migrations: `pnpm --filter web payload migrate:create <name>` per schema change; committed; applied migrations are never edited.

### 11.1 Access per collection
Legend: O owner · M manager · S staff · *scope* = §9.10 staff scope · *parent* = same access as the referenced record · *system* = commands/jobs with `SystemActor` only.
| Collection | read | create | update | delete |
|---|---|---|---|---|
| users | O M all; S active users (name, email, avatar, role only) | system (invitation accept, provisioning) | O all; M staff users only; self: name, avatar, password | never (deactivate instead) |
| groups | O M S | O M | O M | O M |
| invitations | O M | O any role; M staff only | O M (resend, revoke) | never |
| settings | O M S (non-secret fields) | — | O: all; M: terminology, stalledDays | — |
| fieldDefinitions | O M S | O M | O M | O M (hide) |
| workflows | O M S | O M | O M | O M (requires target stage) |
| savedViews | shared: all; personal: owner of view | all (personal); O M (shared) | view owner; O M (shared) | view owner; O M (shared) |
| layouts | O M S | O M | O M | O M |
| organizations | O M all; S scope | O M S | O M all; S scope | O M |
| contacts | O M all; S scope | O M S | O M all; S scope | O M |
| leads | O M all; S scope | O M S | O M all; S scope | O M |
| deals | O M all; S scope | O M S | O M all; S scope | O M |
| sources | O M S | O M | O M | O M |
| lostReasons | O M S | O M | O M | O M |
| projects | O M all; S scope | O M S | O M all; S scope | O M |
| tasks | O M all; S scope | O M S | O M all; S scope | O M; creator within 24 h |
| stageTransitions | parent | system | never | never |
| activity | parent | system | never | never |
| comments | parent | parent | author within 24 h | author; O M (soft) |
| attachments | parent | parent | never | uploader; O M |
| notifications | self | system | self (`readAt` only) | never |
| notificationPrefs | self | system (on user create) | self | never |
| intakeForms | O M | O M | O M | O M |
| intakeSubmissions | O M | system (public route) | never | system (cleanup job) |
| emailMessages | parent; quarantined: O M | system | system (status) | never |
| jobRuns | O M | system | system | never |

### 11.2 Hooks & invariants (admin edits cannot bypass domain rules)
- Every record collection: `beforeChange` → module `validate<Type>Change({ before: originalDoc, after: data, actor })`, the same validators commands use, so admin edits cannot bypass invariants;
  `afterChange` → `diffFields` activity + events; when `stageId` changed outside `changeStage` (no `req.context.stageRecorded`), record `StageTransition` and `stageEnteredAt`.
- `beforeDelete` → module `canDelete` (e.g. a stage in use, a lead with a converted deal).
- `users`: `beforeLogin` throws when `active` is false (login denied); `beforeChange` rejects demoting or deactivating the last active owner (CONFLICT `last active owner`).
- `users` auth config: `tokenExpiration: 604800`, `maxLoginAttempts: 5`, `lockTime: 600000`, `cookies: { secure: true, sameSite: 'Lax' }`, `useAPIKey: false`,
  `forgotPassword: { expiration: 3600000, generateEmailSubject, generateEmailHTML }` → mail module `passwordReset` template linking `${APP_ORIGIN}/reset-password?token=${token}`.
- `email` config: the Cloudflare adapter from §14.3.
- Admin: `admin.user = 'users'`, `access.admin` → `can(actor, 'admin_panel')`; the "create first user" flow is unused because provisioning seeds the owner invitation (§19.3).

---

## 12. API contracts
Payload REST (`/api/<collection>`) serves the Payload admin only. The product API accepts a session cookie or a personal API token (`Authorization: Bearer ops_<userId>.<secret>`, made by an owner or manager under Settings, Profile). The token acts as its user with that user's role and scope; only its SHA-256 is stored, in the user's private `apiTokens` field, and it stops working when it is revoked or the user is deactivated. An OAuth access token (`ops_…`, one hour) is accepted the same way. To keep API calls cheap, a Worker instance remembers a bearer token's user and actor for 15 seconds (`BEARER_TTL_MS` in `apps/web/src/server/auth/context.ts`), so revocation and deactivation take effect within 15 seconds; sessions, failed authentication and Server Actions are never served from that cache. A read-only token is refused on every write route, including the demo purge. Payload's own API keys stay off (`useAPIKey: false`). The product UI uses Server Actions and RSC, and the same use cases are exposed as the product API (§12.3, ADR-0004). Custom route handlers:
| Method & path | Auth | Request | Response | Errors |
|---|---|---|---|---|
| GET `/api/v1/health` | none | — | `{ status: 'ok', version, migration }` | — |
| GET `/api/v1` | session | — | `{ ok, data: { endpoints: { id, method, path, summary, success, body? }[] } }`, body as JSON Schema (§12.3) | 401 |
| POST `/api/v1/auth/login` | none, `RATE_LIMIT_AUTH` | `{ email, password }` | sets Payload cookie; `{ redirect }` | 400, 401, 423 locked, 403 inactive, 429 |
| POST `/api/v1/auth/forgot-password` | none, `RATE_LIMIT_AUTH` | `{ email }` | always 200 | 429 |
| POST `/api/v1/auth/reset-password` | token, `RATE_LIMIT_AUTH` | `{ token, password }` (D-46) | `payload.resetPassword` → cookie; `{ redirect: '/' }` | 400 policy, 410 invalid/expired token, 429 |
| POST `/api/v1/auth/change-password` | session | `{ currentPassword, newPassword }` | 200 | 400 policy, 401 wrong current |
| POST `/api/v1/invitations/accept` | token, `RATE_LIMIT_AUTH` | `{ token, name, password }` (D-46) | creates user, cookie; `{ redirect: '/onboarding' \| '/' }` | 400, 404, 409 expired/revoked/accepted |
| POST `/api/v1/intake/:formKey` | public (§10.3) | JSON or form-encoded base keys + extras; `cf-turnstile-response` | 200 `{ status: 'accepted' \| 'duplicate', message }`; 303 to `redirectUrl` for form posts | 400, 403, 404, 429 |
| OPTIONS `/api/v1/intake/:formKey` | public | — | CORS headers for allowlisted origins only | — |
| POST `/api/v1/files` | session | multipart `{ recordType, recordId, file }` | `{ attachment }` | 400 size/mime, 403 |
| GET `/api/v1/files/:attachmentId` | session | — | streams the object from R2 after authorization | 403, 404 |
| GET `/api/v1/brand/logo` · `/api/v1/brand/favicon` | none | — | streams `brand/*` from R2, `Cache-Control: public, max-age=300`; favicon falls back to an inline SVG letter tile | 404 logo unset |
| GET `/api/v1/notifications/unread-count` | session | — | `{ count }` | — |
| GET `/api/v1/search?q=` | session | `q` 2–80 chars | `{ results: { recordType, id, title, subtitle }[] }` (§12.2) | 400 |
| POST `/api/v1/internal/cron` | `x-internal-secret` via service binding | `{ scheduledTime }` | `{ ran: string[] }` | 401 |
| POST `/api/v1/internal/email/inbound` | `x-internal-secret` | raw MIME; headers `x-envelope-from`, `x-envelope-to` | `{ status }` | 401, 413 (> 25 MiB) |
Cookie creation after Local API login/reset/accept uses Payload's cookie helper for the users collection (verify the exported helper name in M1; else set the Payload token cookie with the collection's cookie options) and record it in the decision register.
The Worker entry `apps/web/worker.ts` (through `src/server/http-policy.ts`) returns 404 for `/api/users/forgot-password`, `/api/users/reset-password`, `/api/users/unlock`, `/api/users/first-register`, `/api/users/verify/*` and `POST /api/users`,
so every set-password path goes through the D-46 policy; Payload admin keeps `/api/users/login`, `/logout`, `/me`, `/refresh-token` (protected by Payload lockout).
Server Actions (one per command) at `apps/web/src/server/actions/<module>/<command>.ts`: `parse(schema)` → `getActor()` → `execute` → `revalidatePath` → return `ActionResult` from `apps/web/src/server/action-result.ts` (`{ ok: true, data } | { ok: false, error: { code, message, fields? } }`); unexpected exceptions go through `actionFailure`, which logs them and returns generic copy with code `INTERNAL`.

### 12.1 Error mapping
| ErrorCode | HTTP | UI treatment |
|---|---|---|
| VALIDATION | 400 | Inline field errors in forms; toast for inline edits |
| NOT_FOUND | 404 | `not-found` page for routes; toast "no longer exists" + remove row for lists |
| UNAUTHORIZED | 401 | Redirect to `/login` (API: the request carried no active session) |
| FORBIDDEN | 403 | `ErrorState` "no access" for pages; toast for actions |
| CONFLICT | 409 | Toast "Updated by someone else, refreshed" + `router.refresh()`; dialog message for business conflicts (e.g. last active owner, open subtasks) |
| ALREADY_DONE | 409 | Info toast + refresh |
| RATE_LIMITED | 429 | Toast "Too many attempts, try again in a minute" |
| UNAVAILABLE | 503 | `ErrorState` with retry; jobs retry next window |
| INTERNAL | 500 | `ErrorState` showing request id; error logged |

### 12.2 Search
For each registered record type visible to the actor: Payload `like` (case-insensitive `LIKE '%q%'`) OR-ed across `searchFields`
(organizations `name, email`; contacts `firstName, lastName, email, phone`; leads `title, email, phone, companyName`; deals `title`; projects `name`; tasks `title`),
AND scope filter, ordered by `updatedAt` desc, 5 results per type, 20 total. D1 FTS5 is deferred to a Phase 3 ADR.


### 12.3 Product API
Attendance uses `GET /api/v1/attendance` for personal history, `GET /api/v1/attendance?view=team` for owners and managers, `POST /api/v1/attendance` for check-in and `POST /api/v1/attendance/check-out` for check-out. Both writes accept optional `reportedAt` (Unix milliseconds) and `note`; check-out also requires `sessionId`. History returns the latest 100 sessions.

Projects expose `GET /api/v1/projects/:id/monthly-design` for scoped monthly work-order settings and `PATCH` on the same path for owners and managers. The write takes `expectedUpdatedAt`, `enabled`, `title`, `assigneeIds`, `issueDay` and `dueDay`. Selected designers must be active project members or the project owner, with delivery access. Monthly work is opt-in; disabling it preserves existing tasks. Enabling starts from the activation date, without generating earlier cycles. Issue and delivery days are configurable from 1 to 31, clamped to the last day of shorter months. Delivery falls in the month following the issue month. Calendar-date task deadlines remain UTC-midnight milliseconds; activation remains a Unix instant.

Guides are short Markdown SOPs that an agent receives when it picks up a matching task, under `/api/v1/guides`. Any active member, human or agent, may list, read, match, create, edit and revert them. Only owners and managers may set a guide's status to active, archive it (`DELETE`) or restore it (`POST .../:id/restore`). A guide created without a status is a draft, and `GET /api/v1/guides/match?taskId=` returns only active guides, so a manager activates a guide written by staff or an agent before agents receive it. Match reads the task with the actor's access (a hidden task is 404) and returns up to 3 guides whose set `appliesTo` fields all fit the task: the same project and group, record type `task` or unset, and at least one keyword in the task title or description. It ranks project matches first, then group, keyword hits and an explicit `task` record type, and caps each body at 6,000 characters. `PATCH` takes `expectedUpdatedAt` and `patch`; a title, body or `appliesTo` change increments `version` and keeps the previous title and body in a history of the last 10 versions. Revert restores one of those versions as a new version. Every write records `updatedById` and an audit event. The list returns a plain array of rows without bodies (`?q=`, `?recordType=`, `?status=`, `?limit=` up to 50, default 20; archived guides only with `?status=archived`).

The product API exposes module use cases over JSON for scripts, integrations and verification. The contract registry `apps/web/src/server/api/contracts.ts` is the list of endpoints: each entry gives the method, path, summary, success status and body schema, and `GET /api/v1` serves it with every body as JSON Schema. Today it covers tasks (`/api/v1/tasks`: list, get, create, update, move, complete, reopen, dates; `POST` and `DELETE /api/v1/tasks/:id/plan` add or remove the actor's personal entry for today), the work queue (`GET /api/v1/tasks/queue` lists claimable tasks, best first: priority, then due date with no date last, then rank; `POST /api/v1/tasks/:id/claim`, `/heartbeat` and `/release`), current focus (`POST /api/v1/current-focus` starts or stops the actor's self-reported current task), and projects (`/api/v1/projects`: list, get, create, update, add and remove members), and the caller's capabilities (`GET /api/v1/capabilities`).

- `GET /api/v1/capabilities` tells the caller what it may do, as `{ ok, data }` with five parts. `actor` is `{ id, name, role, kind ('human' or 'agent'), readOnly, workProfile, groups: [{ id, name }], recordTypes }`, where `readOnly` is the token's flag (false for a session) and `recordTypes` is the list a staff work profile is restricted to, or null. `workspace` is `{ name, currency, timezone, locale }`. `can` holds booleans from the same rules the commands enforce (`can` and `isManagerUp` in platform policy): `manageMembers`, `manageSettings`, `billing`, `archiveRestore`, `importExport`, `reports`, `seeTeam`, `assignWork`, `createRecords`, `claimQueue` (agent members only), `sendEmail`, `sendSms` and `placeCalls`. A read-only token reports false for every one of them except `reports` and `seeTeam`, which are reads. `features` is `{ calling, email, sms, portal, intakeForms }` from the workspace's voice, mail and text configuration. `limits` is `{ leaseSecondsDefault, leaseSecondsMin, leaseSecondsMax, listPageMax }` and `api` is `{ openapi }`. A flag says whether the role may try the action; a feature that is off still refuses it.
- Authentication is the Payload session cookie from `POST /api/v1/auth/login`; without an active session every endpoint returns 401.
- Request bodies are JSON and validated against the registry schema, which is the module's zod schema minus path params. Records are read with the actor's access, as in the UI.
- Every JSON response is an `ActionResult`: `{ ok: true, data }` or `{ ok: false, error: { code, message, fields? } }`. This covers the record and work endpoints and the collaboration ones (comments, files, email, notifications, search, text messages, demo data). The auth endpoints under `/api/v1/auth` keep their own simpler bodies, and `GET /api/v1/health` is a plain status document. The status comes from §12.1 for failures (a request with no active session is 401 `UNAUTHORIZED`) and from the registry for success (200, or 201 for creates). A `VALIDATION` failure carries `error.fields`, keyed by dotted input path.
- Lists return `data: { records, total, page, pageSize, hasMore }` and take `?page=` (from 1) and `?limit=` (1 to 100, 50 by default); a value out of range is a 400. Leads, deals, organizations and contacts also take `?q=`, `?ownerId=` and `?sort=` (leads and deals also `?stageId=`); tasks take `?q=`, `?stageId=`, `?assigneeId=`, `?projectId=`, `?unassigned=true`, `?stageCategory=` and `?priority=` (comma lists), `?dueBefore=` (Unix ms) and `?sort=rank|priority|due`, and each task row carries `stageCategory`, `completedAt`, `claimedAt` and `leaseExpiresAt`. Groups, members and invitations have list endpoints too (members and invitations for owners and managers). Notifications return `data: { records, total }`, and search returns `data: { records }`.
- `DELETE /api/v1/<leads|deals|contacts|organizations|tasks|projects>/:id` archives a record (soft delete) and `POST .../:id/restore` brings it back; both are for owners and managers and both return `{ type, id, updatedAt }`, where `updatedAt` is the version after the change. Archive takes an optional `?expectedUpdatedAt=`. Restore takes an optional `expectedUpdatedAt` in the body: when omitted it restores the archived record's current version, and when given and stale it returns 409 `CONFLICT`. Restoring a record that is not archived returns 404.
- `POST /api/v1/tasks` takes an optional `requestKey` (1 to 128 characters, trimmed) that makes the create idempotent per workspace. A repeat with a key that already created a task, including concurrent repeats, creates nothing and returns the first task plus `duplicate: true` with status 200; a new task returns 201. A key whose task the caller cannot read returns 409 `CONFLICT`. A create without a key always creates.
- `GET /api/v1/openapi.json` is the whole API as an OpenAPI 3.1 document, built from the contract registry. A path under `/api/v1` that nothing serves answers 404 `NOT_FOUND` in the usual shape.
- Writes that change a versioned record take `expectedUpdatedAt`; a stale version returns 409 `CONFLICT`.
- A route calls the same module command as the matching server action and contains no business rules. `apiRoute` in `apps/web/src/server/api/http.ts` owns authentication, status mapping and exception handling.

#### Reports and saved views

The Figures page and saved views are on the product API, so agents get chart-ready figures and can manage views through the generated OpenAPI tools.

- Reports are read only and for owners and managers, as the page is. Staff get 403 `FORBIDDEN` on every `/api/v1/reports/*` endpoint.
- `GET /api/v1/reports/pipeline` returns the cached pipeline summary the page shows (one minute per person): `range` is `null`, `totals` holds `openPipelineMinor`, `openDeals` and `winRate`, and `series` holds `dealsByStage`, `leadsByStage` and `leadSources`.
- `GET /api/v1/reports/revenue`, `/figures`, `/time` and `/retainers` take `?range=` (`7d`, `30d` by default, `90d`, `ytd` or `custom`) and, with `custom`, `?from=` and `?to=` as `YYYY-MM-DD`. A bad `range`, an invalid date or `from` after `to` is a 400 with `error.fields`. The reply carries `range: { key, from, to }`.
- `revenue` returns `revenueWonByMonth`: deals in a won stage by the UTC month they closed, valued in the most used currency of those deals. The page's "Won, last 6 months" chart is the same figure for the six months ending now.
- `figures` returns the page's headline `totals`, the `owners` table and the `leadSources` series. `time` returns minutes by person and by project. `retainers` returns the retainer projects table.
- Every series is `{ docs, points: [{ label, value, ... }] }` and every table is `{ docs, columns, rows }`. Money is in minor units beside a `currency` code; `null` means mixed currencies or none.
- `GET /api/v1/views?recordType=` lists the shared and own saved views of a record type. `POST /api/v1/views` saves one (`recordType`, `name`, optional `kind`, `filter`, `sort`, `columns`) as the caller's personal view, or as a shared view with `shared: true`, which only owners and managers may do (403 otherwise). Lead filters accept `q`, `stages`, `source` and `owner` only. `DELETE /api/v1/views/:id` removes a personal view of the caller, or a shared view for an owner or manager; a view the caller cannot see is 404. The Leads page's save action uses the same save code.

#### Setup endpoints (workflows, playbooks, portal links, exports)

Each endpoint is a thin route over the same module use case or query as the matching settings page or server action, with the same role rule. All are in the contract registry (`apps/web/src/server/api/contracts-setup.ts`) and in `GET /api/v1/openapi.json`. A read-only token is refused on the writes.

- `GET /api/v1/workflows` returns `{ workflows }` for every signed-in role. Each workflow has `id`, `recordType` (lead, deal, project, task and any other configured type), `name`, `defaultStageId` and `stages`. Each stage has `id`, `name`, `category` (backlog, open, active, waiting, done_success, done_failure or cancelled), `color`, `position` (its order), and, when set, `probability` and `requiredFields` (the fields a record must have before it enters the stage). Workflows are read only here; editing stays in Settings, Workflows.
- `GET /api/v1/playbooks` returns the onboarding playbooks as an array; `PUT /api/v1/playbooks` replaces the whole set with the array in the body and returns the saved set. Both are for owners and managers (403 otherwise). The body is validated by `playbooksSchema` (up to 50 playbooks, up to 100 tasks each, at most one `onDealWon`); a failure is a 400 with `error.fields`, and nothing is saved. A stored set that no longer validates reads as an empty array. Like the Settings page, a save writes no audit event and revalidates `/settings/playbooks`.
- `POST /api/v1/billing/portal-links` takes `{ contactId }` and returns 201 with `{ link, url }`. The contact must be visible to the caller, belong to a company and have an email, otherwise 404 or 400. This makes a `full` link and works for 30 days. It sends no email: the Settings page also only shows the address to copy, and the API never mails it. `url` is returned in this response only; no later response carries the token or its stored hash. `GET /api/v1/billing/portal-links?organizationId=` lists a company's links of both scopes, newest first (up to 50), each with `scope`, `state` (active, expired or revoked), `expiresAt` and `lastOpenedAt`. `DELETE /api/v1/billing/portal-links/:id` revokes a link at once and returns the link with `state: revoked`; revoking a revoked link succeeds, and an unknown id is a 404. All three are for owners and managers and record `portal.link_sent` or `portal.link_revoked` in the security log.
- `GET /api/v1/export/:recordType` also accepts `tasks` and `projects`, next to organizations, contacts, leads and deals. It uses the same CSV rules (UTF-8 with a byte order mark, CRLF rows, cells quoted when they hold a comma, quote or line break, quotes doubled), the same owner or manager restriction, and the same `export.downloaded` audit event. Archived records are left out. Task columns: `title`, `stage`, `priority`, `assignees` (names joined with `; `), `due`, `project`, `created`. Project columns: `name`, `organization`, `stage`, `owner`, `start`, `targetEnd`, `created`. Dates are UTC days.

#### Import of tasks and projects
`POST /api/v1/import` takes `{ recordType: "task" | "project", csv, dryRun? }` and answers 200 `{ total, created, skipped, errors: { row, message }[], ignoredColumns }`. The same engine serves Settings, Import. Only owners and managers may import (staff get 403). The CSV is text of at most 5,000,000 characters and 500 data rows; more is a 400 `VALIDATION`. `GET /api/v1/import/template/task` and `.../project` download the header row. Organizations, contacts, leads and deals import through Settings, Import.

- A dry run (`dryRun: true`) checks every row exactly as a real run would and saves nothing. A real run creates each valid row through the app's own create command, so scope, assignee and notification rules apply, and reports bad rows without stopping the rest. `row` counts from 1 at the first data row.
- Header names are matched without regard to letter case; other columns are listed in `ignoredColumns`. Task columns: `title` (required), `description`, `priority` (none, low, medium, high, urgent), `startAt`, `dueAt`, `stage`, `project`, `assignee`, `repeat` (none, daily, weekly, biweekly, monthly, quarterly, yearly). Project columns: `name` (required), `description`, `organization`, `owner`, `members` (semicolon separated), `startAt`, `targetEndAt`. Custom field columns and project stages are not imported.
- Dates are written `YYYY-MM-DD` and stored as 00:00 UTC of that day, like a date picked in the app. Any other form is a row problem.
- Names resolve by exact match, ignoring letter case, to the project, stage, organization or person. A person is matched by email when the cell holds an `@`, otherwise by name, and must be active. A name that matches nothing or several records is a row problem; the importer never guesses.
- A task goes into the stage named in `stage` through the stage-move command (a transition row is written); with no stage it starts in the default stage of the task workflow. Moving to a done stage completes it, and a completed task with a repeat and a due date creates its next occurrence as in the app. A task with a `project` must be in a project the importer can read; the project must already exist, so import projects first.
- A task is skipped when a task with the same title (any letter case), project and due date already exists, or appears earlier in the file. A project is skipped when a project of the same name exists. Importing the same file again therefore creates nothing and reports every row as skipped.

#### Intake form management
Owners and managers manage the forms of §10.3 under `/api/v1/intake-forms`; a staff member gets 403 and a read-only API token cannot call the writes. The settings screen and the API call the same use cases in `@ops/module-intake`, so both enforce the same rules.

| Method and path | Effect |
|---|---|
| `GET /api/v1/intake-forms` | Every form with `id`, `key`, `name`, `active` (whether it accepts leads), `allowedOrigins`, `defaultOwnerId`, `defaultSourceId`, `defaultAssigneeIds`, `notifyUserIds`, `notifyGroupIds`, `successMessage`, `redirectUrl`, `emailAlias`, `requireTurnstile`, `serverKeyCount` and `questionCount`. |
| `GET /api/v1/intake-forms/:id` | One form with the same settings plus `formFields` (the hosted questions) and `fieldMap`. |
| `POST /api/v1/intake-forms` | Takes `name` and `key` (2 to 60 lowercase letters, digits and hyphens) and returns 201 with the new form: active, Turnstile required, no allowed origins, no server key and the default answer mapping. A key that another form already uses returns 409 `CONFLICT`, here and on `PATCH`. |
| `PATCH /api/v1/intake-forms/:id` | Takes any of the settings the screen edits, including `active`. The sent values overlay the stored form and the whole result is validated, so every settings rule applies. `allowedOrigins` holds exact origins (scheme and host, no path); `redirectUrl` is an absolute http or https URL; `emailAlias` is 2 to 64 lowercase URL-safe characters; `successMessage` is 1 to 500 characters. Returns the form. |
| `PUT /api/v1/intake-forms/:id/fields` | Takes `fields` (at most 20 questions, each with the stored question properties and a `target`) and optionally `fieldMap`. The questions replace the stored ones; each `target` is written into the field map under the question key. A `fieldMap` replaces the stored map first and holds at most 60 answer names. Every target is a built-in lead field, `custom:<key>` of a lead custom field, or `ignore`. |
| `POST /api/v1/intake-forms/:id/rotate-key` | Adds a server key and returns `{ serverKey }` once. Earlier keys keep working. |

Only the SHA-256 of a server key is stored, and no endpoint returns a stored key or hash; the lists report `serverKeyCount`. Intake forms carry no `updatedAt` precondition: concurrent edits are last write wins, as on the settings screen. Lead creation stays the only destination.

#### Approval of agent sends

An agent member (kind `agent`) never sends outside the workspace on its own. `POST /api/v1/email/send` and `POST /api/v1/sms/send` run the same validation and record-access checks for an agent as for a person, then store the message with status `pending_approval` and answer 202 `{ status: "pending_approval", id }`. Nothing is sent, and the message never shows as sent: the record's email history, the inbox and `GET /api/v1/email` report its status as `pending_approval`. People send immediately, as before.

- `GET /api/v1/approvals` lists waiting emails and texts, oldest first, with `?limit=` (1 to 100, 50 by default). Only owners and managers may call it (403 otherwise), and a message whose record the caller cannot read is left out.
- `POST /api/v1/email/:messageId/approve` sends the message; `POST /api/v1/email/:messageId/reject` refuses it and takes an optional `reason` of up to 500 characters. Both serve texts as well as emails. Only an owner or manager may decide; staff, agents and read-only tokens get 403, and an unknown message or a record the caller cannot read gets 404.
- Approval repeats every check of a normal send before it claims the message: the transport is configured (503 and the message keeps waiting when it is not), the stored recipients and body still validate, the approver can read the record and its attachments, and for a text the record still has a phone number with a country code. Nothing is claimed when a check fails.
- The first decision wins. One guarded update moves the message out of `pending_approval`, so two simultaneous approvals send once, and every later decision answers 409 `CONFLICT`. An approved message is `queued` while it sends, then `sent` or `failed` (502, as for a normal send); a failed approved send is not decided again.
- The decision is stored on the message as `decidedBy`, `decidedAt` and `decisionReason`, shown with the message in the record's email history, returned by `GET /api/v1/email` as `decision: { byId, byName, at, reason }`, and written to the record's activity as `email.approved` or `email.rejected` with the decider as actor. `requestedBy` holds the agent that asked.
- When a message starts waiting, each active owner and manager who can read the record gets an in-app `automation` notification linking to the record, unless their preferences turn that type off. Nobody is emailed.

#### Client approval of deliverables

An agency sends a client contact a private link by email; the client opens it without signing in, reads what waits for them, and approves it or asks for changes. The CRM records the answer on the work, writes a project activity entry and notifies the team. The link is a portal link with the `approvals` scope: it is stored as a SHA-256 hash, expires after 30 days, can be revoked, and is scoped to the contact's company, exactly as for quote accept and decline. A portal link has a `scope`, `full` (the default, and the value of every link made before scopes existed) or `approvals`. A `full` link, made by owners and managers from the client's Billing tab, opens quotes, invoices, project progress and the approvals. An `approvals` link opens only the company heading, "Waiting for your approval", "Your earlier answers" and the private-page footer. For that scope the server does not read quotes, invoices or projects at all, the quote and invoice pages answer as a wrong link would, and quote accept and decline are refused with the neutral reply. A wrong, expired or revoked link gets the same neutral reply for every action.

Two kinds of work can be approved. A deliverable has the statuses `draft`, `sent_to_client`, `approved` and `changes_requested`; the legal moves are draft to sent, sent to approved or changes requested, and changes requested to sent. A content item adds `awaiting_approval`, `changes_requested` and `approved` to `draft`, `scheduled` and `published`.

Sending (anyone who may update the project, which includes people responsible for it and agent members, because an `approvals` link shows nothing financial; no owner or manager role is needed. An agent member's live send goes through the same email path as any agent send, so the email waits as `pending_approval` for an owner or manager, §12.3, and the deliverable stays as it is until the email is sent):

- `POST /api/v1/deliverables/:id/send-for-approval` takes `{ contactId?, message?, dryRun? }`. `contactId` defaults to the company's oldest contact that has an email; it must belong to the project's company. The deliverable must be a draft or have requested changes (else 409).
- `POST /api/v1/projects/:id/content-approvals` takes `{ contentItemIds | month, contactId?, message?, dryRun? }` where `month` is `YYYY-MM` and selects the project's items by publish date. It sends one email with one link for the whole batch. Items must be drafts or have requested changes; a month selects only those, and explicit ids that include any other item are refused with 409.
- `dryRun: true` returns the recipient, subject and body text with the link replaced by a placeholder, plus `emailEnabled`; it issues no link, sends nothing and changes nothing. Without it, a fresh `approvals` portal link is issued, the email goes through the same send path as `POST /api/v1/email/send` with the caller's own credentials (so it is kept in the contact's email history and any rule that applies to that path applies here), and the work is marked sent. If the transport is disabled the call answers 503 and changes nothing. If the send fails, the new link is revoked (the sender may revoke only a link with the `approvals` scope this way). The response never carries the link. Tokens are stored hashed, so an earlier link cannot be reused: every send issues one link, and earlier links stay valid until they expire or are revoked. The email text itself contains the link, so the contact's email history holds it.
- `GET /api/v1/projects/:id/deliverables` lists a project's deliverables with `status`, `sentAt`, `respondedAt`, `responseNote` and `respondedByContactId`.

Answering (public, authorized only by the token):

- The portal page lists, under "Waiting for your approval", the deliverables with status `sent_to_client` and the content items with status `awaiting_approval` of the company's projects, and under "Your earlier answers" the ones already answered. A deliverable shows its title, the project, its plain-text description, an Open button for its link (only `http` and `https` addresses become a link; it opens in a new tab with `rel="noopener noreferrer"`) and its attachment: an image (PNG, JPEG, GIF or WebP) shows inline and any other file shows a download link with its name and size. A content item shows the channel, the planned date and the caption as written. Owners, assignees, internal notes and other companies' work are never read.
- `GET /portal/:token/files/:attachmentId` serves an attachment read-only through the token. It returns the file only when a deliverable that is currently visible to that link's company (status `sent_to_client`, `approved` or `changes_requested`, in one of the company's projects) carries it and the file was uploaded to that project; every other case, including a wrong, expired or revoked token, answers the same 404 with no body detail. The response has the stored content type, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox` and `Cache-Control: private, no-store`; images are `inline` and all other types `attachment`. Content items have no attachment field, so they have no files.
- Approve and Request changes (a note is required) carry the version the client read, which is the record's `updatedAt`. The write is a compare-and-set on that version, and the move must be legal for the record's status. A second answer to an answered record, and an answer to a version edited or re-sent since, are refused with 409 `CONFLICT`; two quick clicks record once. A content batch approval answers each item the same way and reports how many were approved and how many changed meanwhile.
- An answer stores the portal contact in `respondedByContactId` and leaves `respondedBy` empty, writes a `field.changed` project activity entry (`deliverable.response` or `content.response`, with `via: client_portal`, the contact and the version) with no staff actor, and notifies the project owner, the record's owner and every active owner with a `client_response` notification. A refused repeated or stale answer writes an audit event; a refused answer by a link that is revoked or expired writes nothing.
- A link may attempt six answers a minute; more are refused with `RATE_LIMITED` and `retryAfterSeconds`. The count is kept per Worker instance; the version check is what makes a repeat harmless across instances.

Description and comments:

- `POST /api/v1/projects/:id/deliverables` accepts an optional `description` (plain text, up to 5,000 characters, trimmed; blank is stored as none). A deliverable has no edit command, so there is no update path.
- A deliverable and a content item each have one comment thread. A comment has a `side` (`client` or `staff`), the author's display name, a plain-text body of 1 to 2,000 characters (trimmed; empty is refused) and a time. The portal shows the thread under the item, oldest first, as text with line breaks; markup is never interpreted. Both sides see the whole thread.
- `GET /api/v1/deliverables/:id/comments` and `GET /api/v1/content/:id/comments` return `{ comments }`, oldest first. `POST` to the same paths takes `{ body }`, answers 201 with the comment and posts as staff. The caller must be able to see the item to read, and to update its project to post; an unknown or invisible id is 404. A read-only token cannot post (403), and agent members read and post as staff.
- A client posts through the portal with the token only, counted against the same six-a-minute limit as answers (`RATE_LIMITED` with `retryAfterSeconds`). The item must be visible to the link's company (a draft deliverable or a content item never sent is not), otherwise the neutral not found reply; a wrong, expired or revoked link gets the portal's neutral reply and saves nothing.
- Each post writes a `field.changed` project activity entry (`approval.comment`, with `via` of `staff` or `client_portal`). A client comment notifies the project owner, the item's owner and every active owner with a `client_response` notification. A staff comment sends no email and no notification to the client automatically; the client sees it the next time they open their link. Tell them in the covering note of the send, or by any message.
- A request for changes still requires a note. The note is also saved as the first comment of the thread (without a second activity entry), so the history is in one place.

Locking: a deliverable has no edit command, and `approved` has no legal exit, so an approved deliverable cannot change. A content item that was sent for approval can become `scheduled` or `published` only from `approved`; staff cannot set `awaiting_approval`, `approved` or `changes_requested`. Editing the title, caption or channel of an approved or scheduled item that was sent for approval returns it to `draft`, and it needs a new send. Items never sent for approval keep the earlier rules.

Possible follow-ups, not built: staff comment emails to the client, attachments on content items, and platform-accurate social previews.

---

## 13. Worker entry & background jobs
`apps/web/worker.ts`:
```ts
import openNext from './.open-next/worker.js'
import { dispatchCron, bridgeInboundEmail } from '@ops/adapter-cloudflare'

export default {
  fetch: openNext.fetch,
  scheduled: (controller, env, ctx) => { ctx.waitUntil(dispatchCron(env, controller.scheduledTime)) },   // POST self /api/v1/internal/cron
  email: (message, env, ctx) => { ctx.waitUntil(bridgeInboundEmail(env, message)) },                   // raw stream read once; POST self /api/v1/internal/email/inbound
} satisfies ExportedHandler<CloudflareEnv>
```
Bindings: `D1`, `R2`, `EMAIL` (`send_email`), `WORKER_SELF_REFERENCE` (service → own Worker), `RATE_LIMIT_INTAKE` (`ratelimits`, `simple { limit: 10, period: 60 }`),
`RATE_LIMIT_AUTH` (`ratelimits`, `simple { limit: 20, period: 60 }`); secrets `PAYLOAD_SECRET`, `INTERNAL_SECRET`, `TENANT_SECRET`, `TURNSTILE_SECRET`, optional `RESEND_API_KEY`;
vars `TENANT_SLUG`, `APP_ORIGIN`, `INBOUND_DOMAIN`, `TURNSTILE_HOSTNAMES`, `MAIL_TRANSPORT` (`cloudflare | resend | console`).
Rate limits are per Cloudflare location and eventually consistent, so Turnstile, Payload lockout and dedupe stay primary. `/__scheduled` is blocked in production.

| Job | Cadence | Idempotency | Behavior |
|---|---|---|---|
| `invitations.expire` | hourly | `jobRuns (job, hourStart)` | Pending past `expiresAt` → expired |
| `tasks.dueSoon` | every run | notification `(taskId, due_soon, dueLocalDate)` | Open tasks due within 24 h (tenant timezone) → notify assignees |
| `tasks.overdue` | every 15-minute scheduler window | `(taskId, overdue, dueDate, userId)` | Open tasks due before the tenant's current calendar day notify assignees once per overdue episode; UTC calendar-date storage determines the cutoff. An episode ends when the task closes, is archived, moves to another person or gets a later due date. |
| `schedule.dueSoon` | every run | `(scheduleId, due_soon, dueLocalDate, startsAt, userId)` | Scheduled callbacks and appointments within 24 hours notify active assignees who can read the parent lead or contact. Separate continuation state prevents task reminders from skipping schedule reminders. |
| `work.monthlyDesign` | every run, tenant-local issue date | Unique task `monthlyOccurrenceKey` per project and issue month; per-task assignment notification keys | Opted-in active projects generate independent non-repeating design tasks. Retry recovers an existing occurrence and unfinished assignment notices before advancing the project cursor. Each run reads at most 100 projects. |
| `digest.send` | every run | `(userId, digest, localDate)` | Users whose `digestLocalTime` passed today: overdue, due today, new assignments, mentions |
| `records.stalled` | first run after 09:00 tenant time | `(recordId, stalled, updatedAt, userId)` | Leads/deals/projects in a non-terminal stage longer than `stalledDays` → notify the owner once until the record is edited |
| `intake.cleanup` | daily | `jobRuns (job, localDate)` | Delete `rejected_*` submissions older than 30 days |
| `notifications.sweep` | every run | none needed; each pass is idempotent | Marks read each unread `overdue`, `due_soon` and `stalled` notification whose condition has ended (task closed, archived, reassigned away from the recipient, due date moved, record edited, due time passed). Marks `running` job runs older than 1 hour `failed` with error `abandoned`. |
| `retention.prune` | daily | none needed | Deletes read system notifications (`overdue`, `due_soon`, `stalled`, `digest`) older than 60 days; marks unread ones older than 30 days read; deletes finished job runs older than 14 days, keeping the newest run and newest completed run of each job. Notifications addressed by a person are never touched. The limits live in `RETENTION` (`packages/platform/src/contracts/retention.ts`). |

The dispatcher closes every claimed run: `completed` with its counters, or `failed` with the error text when the job returns an error or throws. A job saves its cursor on the run it claimed; the cursor counts only once that run is `completed`. `pnpm cleanup:notifications` applies the same rules once to existing data (dry run by default, `--execute` to apply, `--remote <slug>` with `OPS_ALLOW_LIVE=1` for a live tenant).
Each job processes ≤ 200 records per run and continues next run (cursor design: §21.4); logs `{ job, window, processed, created, skipped, durationMs }`.

---

## 14. Email

### 14.1 Outbound templates (`@ops/module-mail/templates`)
| Template | Trigger | Subject (en; terminology-aware) |
|---|---|---|
| invitation | invitation created or resent | `{inviterName} invited you to {appName}` |
| passwordReset | Payload `forgotPassword.generateEmailHTML/Subject` | `Reset your {appName} password` |
| assigned | notification `assigned` | `{actorName} assigned you: {recordTitle}` |
| mentioned | notification `mentioned` | `{actorName} mentioned you on {recordTitle}` |
| dueSoon / overdue | jobs | `Due soon: {taskTitle}` / `Overdue: {taskTitle}` |
| digest | job | `Your {appName} summary for {localDate}` |
| intakeReceived | intake accepted | `New {leadSingular}: {title}` |
| emailReceived | inbound email on a record | `New email on {recordTitle}` |
| stalled | job | `{recordTitle} has been in {stageName} for {days} days` |
Layout: 600 px single-column table, logo from `${APP_ORIGIN}/api/v1/brand/logo`, app name, body, one primary button (brand color), footer with a notification-settings link. Always `html` + `text`. No tracking pixels.
When the tenant template is `sensitive`, bodies contain only the record title and link; never field values or intake payloads.

### 14.2 Sender resolution
`from = "{settings.email.fromName} <{settings.email.fromAddress}>"` when `senderStatus = 'verified'`; otherwise `"{appName} <no-reply@notify.<PLATFORM_DOMAIN>>"` (D-41; the single sending subdomain is onboarded once).
Send errors: `E_SENDER_NOT_VERIFIED` → set `senderStatus = 'unverified'`, retry once with the platform sender; `E_RATE_LIMIT_EXCEEDED` → RATE_LIMITED (jobs retry next run); `E_VALIDATION_ERROR` → VALIDATION, logged.
Email Service limits honored by construction: 50 recipients per email across to/cc/bcc (every notification email has one recipient), 5 MiB total message size (no attachments on notification emails), 16 KB custom headers.
Resend fallback: `fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND_API_KEY } })` inside `ResendMailSender`; no SDK.

### 14.3 Payload email adapter
`@ops/adapter-cloudflare` exports `payloadEmailAdapter({ sender, defaultFromAddress, defaultFromName })` returning Payload's adapter function
`({ payload }) => ({ name: 'cloudflare-email-service', defaultFromAddress, defaultFromName, sendEmail: async (message) => … })`, which maps Payload's message (`to`, `subject`, `html`, `text`) to `MailSender.send`
and throws on error. `payload.config.ts` builds `sender` from `MAIL_TRANSPORT` and the `EMAIL` binding (via the Cloudflare context), `defaultFromAddress` per §14.2.

### 14.4 Inbound routing
| Tenant host type | Setup | Path |
|---|---|---|
| Customer domain in the platform operator's Cloudflare account (exception; e.g. `crm.customer-example.com`) | Email Routing → Settings → Subdomains: enable `in.<host>`; catch-all rule → Worker `ops-<slug>` | tenant Worker `email()` → internal inbound route |
| Platform domain (`<slug>.<PLATFORM_DOMAIN>`) | One subdomain `in.<PLATFORM_DOMAIN>` with catch-all → Worker `ops-mail-router` | router parses local part `<slug>--<local>` → service binding `TENANT_<SLUG>` → tenant internal inbound route with that tenant's `INTERNAL_SECRET_<SLUG>`; unknown slug → `message.setReject('Unknown recipient')` |
Why the router: a zone supports at most 30 domains for Email Routing + Email Sending combined, so per-tenant subdomains on the platform zone do not scale. Each domain allows 200 routing rules; catch-all avoids per-address rules.
Limits: inbound messages larger than 25 MiB are rejected by Email Routing; `bridgeInboundEmail` reads `message.raw` into an `ArrayBuffer` exactly once (single-use stream) and posts it with envelope headers.
`ops-mail-router` config is generated by `scripts/gen-wrangler.ts` from all tenants with `host` on the platform domain.

---

## 15. UI system (`@ops/ui`)

### 15.1 Setup (in `packages/ui`)
`pnpm dlx shadcn@4.21.0 init` → Base UI, base color `neutral`, CSS variables, components path `src/components/ui`. Then:
`pnpm dlx shadcn@4.21.0 add sidebar breadcrumb button input textarea label field select native-select combobox checkbox switch radio-group badge avatar card dialog alert-dialog sheet drawer popover dropdown-menu command tooltip tabs table skeleton separator scroll-area sonner calendar progress toggle-group kbd empty spinner pagination`
(all names verified in the official registry index on 13 Sep 2026; a date picker is composed from `popover` + `calendar`).
Vendored component source stays unmodified except token usage and documented variants; every modification is listed in `packages/ui/README.md`.

### 15.2 Tokens (`packages/ui/src/styles/tokens.css`)
Keep the shadcn `neutral` tokens generated by `init` verbatim for `:root` and `.dark`. Add:
```css
:root {
  --success: oklch(0.62 0.13 150); --success-foreground: oklch(0.99 0 0);
  --warning: oklch(0.75 0.15 75);  --warning-foreground: oklch(0.2 0 0);
  --info: oklch(0.62 0.12 245);    --info-foreground: oklch(0.99 0 0);
  --stage-gray: oklch(0.65 0.01 250); --stage-blue: oklch(0.62 0.13 250); --stage-green: oklch(0.62 0.13 150); --stage-amber: oklch(0.75 0.15 75);
  --stage-red: oklch(0.6 0.19 27); --stage-violet: oklch(0.58 0.15 295); --stage-teal: oklch(0.63 0.1 190); --stage-pink: oklch(0.65 0.17 350);
}
.dark { /* same hues, lightness +0.08 for each --stage-* and semantic token */ }
```
Brand overrides are injected at runtime by `(app)/layout.tsx` as a `<style>` element from `brandTokens()` (§9.12). Radius: sm `0.375rem`, md `0.625rem` (default), lg `0.875rem`.

### 15.3 Typography, density, motion
Fonts: Geist (sans), Geist Mono; numeric table cells `tabular-nums`. Base app text `text-sm`.
Scale: page title `text-xl font-semibold`; record title `text-2xl font-semibold`; section title `text-sm font-medium`; meta `text-xs text-muted-foreground`.
Density: toolbar controls `size="sm"` (h-8); table rows h-10; cards `p-4`; page padding `px-6 py-4` (≥ md) / `px-4 py-3` (< md); section gap `gap-4`, control gap `gap-2`; forms `max-w-2xl`; tables full width.
Motion: shadcn defaults only; honor `prefers-reduced-motion`. Focus rings from tokens; never removed. Breakpoints: Tailwind defaults; mobile < `md` (768 px).

### 15.4 Composite components (≤ 250 lines each; no data fetching; receive translated strings)
`AppShell`, `AppSidebar`, `AppHeader`, `BrandLogo`, `PageHeader`, `EmptyState`, `ErrorState`, `TableSkeleton`, `DataTable` (TanStack v9: columns, server pagination, sorting, selection, column visibility),
`FilterBar`, `ViewSwitcher`, `SavedViewMenu`, `BulkActionBar`, `KanbanBoard` (pragmatic dnd; collapsed terminal columns; touch fallback), `StagePill`, `StageSelect`, `PriorityIcon`, `UserAvatar`,
`AvatarStack` (3 + count), `UserPicker`, `RecordPicker`, `DateField` (popover + calendar), `MoneyField`, `CustomFieldsForm`, `RecordPageLayout`, `ActivityFeed`, `CommentComposer` (mentions via command popover),
`AttachmentList`, `NotificationBell`, `CommandMenu`, `ConfirmDialog`, `TaskSheet`, `CalendarMonth` (own month grid), `GanttView` (Phase 3 wrapper around SVAR), `MarkdownLite`.
Priority icons: none `lucide:Minus`, low `lucide:SignalLow`, medium `lucide:SignalMedium`, high `lucide:SignalHigh`, urgent `lucide:CircleAlert`.

---

## 16. App shell & sidebar

### 16.1 Structure
`SidebarProvider` (default open; persisted state as implemented by the shadcn sidebar) → `AppSidebar` (`variant="inset"`, `collapsible="icon"`, `--sidebar-width` 16rem, mobile 18rem offcanvas sheet) + `SidebarInset` → `AppHeader` + `<main>`.

### 16.2 Sidebar content (top to bottom)
**SidebarHeader:** `BrandLogo` (settings logo at 24 px, else a letter tile using `--sidebar-primary`) + `appName` (truncate); collapsed shows logo only with tooltip.

Groups and links come from one model (`navSections`, [navigation design](design/navigation.md)); the command menu and the `g` shortcuts read the same model, so no surface offers a link the sidebar hides. Labels come from tenant terminology, then locale copy.
| Group | Item | Icon | Route | Visible when | Badge |
|---|---|---|---|---|---|
| (none) | Today | `lucide:LayoutDashboard` | `/` | always | — |
| (none) | Attendance | `lucide:Clock` | `/attendance` | always | — |
| Work | My tasks | `lucide:CircleCheckBig` | `/my-tasks` | module work | your overdue tasks (alert tone) if > 0 |
| Work | Tasks, Projects, Calendar, Content, Repeating | `lucide:ListTodo`, `FolderKanban`, `CalendarDays`, `FileText`, `Repeat2` | `/tasks`, `/projects`, `/calendar`, `/content-calendar`, `/tasks/repeating` | module work; not for sales-profile staff | — |
| Work | Team assignments | `lucide:Users` | `/team` | module work, owner or manager | — |
| Clients (label from terminology) | Organizations, Contacts | `lucide:Building2`, `Contact` | `/organizations`, `/contacts` | module crm | — |
| Sales | Sales workspace, Leads, Deals | `lucide:PhoneCall`, `UserPlus`, `Handshake` | `/sales`, `/leads`, `/deals` | module crm; owner or manager | Leads: leads waiting on you (alert tone) if > 0 |
| Sales (staff) | Leads, Intake | `lucide:UserPlus`, `FileText` | `/leads`, `/leads/intake` | module crm; sales profile | Leads: leads waiting on you (alert tone) if > 0 |
| Utilities | Reports, Inbox, Billing | `lucide:ChartNoAxesCombined`, `Mail`, `ReceiptText` | `/reports`, `/inbox`, `/billing` | owner or manager, and the link's module | — |

Badge counts come from `GET /api/v1/nav/counts`, load after the page, refresh when the tab is shown again and take no layout space; a collapsed sidebar shows a dot. Pinned saved views are not built.

**SidebarFooter:** one account row (avatar, name, email, `lucide:ChevronsUpDown`) opening a DropdownMenu: Profile (`/settings/profile`), Settings (`/settings/general`, `/settings/profile` for staff), Keyboard shortcuts (dialog), Theme (Light, Dark, System) and Log out. Language is set per workspace in Settings, General.

`SidebarRail` enabled. Active item: exact match, or prefix match for detail routes. All labels via terminology/i18n. Calendar (`/calendar`) and Timeline (`/timeline`) are views of Tasks, reached from the Tasks view tabs, the command menu and `g` then `c`; Tasks stays active while either is open.

### 16.3 Header (`AppHeader`: h-12, sticky top-0, border-b, bg-background)
Left: `SidebarTrigger` · vertical `Separator` · `Breadcrumb` (group › page, or section › record title; ≤ 3 levels; titles truncated at 32 chars; below md only the last level). A top-level page shows its sidebar group first ("Sales › Leads").
Right: Search button (`lucide:Search`, "Search workspace", `Kbd` ⌘K; label from lg) → `CommandMenu` · New DropdownMenu (`lucide:Plus`; label from lg): task, project, lead, contact, organization, filtered by modules and by the same rules as the sidebar · `NotificationBell` (`lucide:Bell`; sheet; "Mark all read"; click → record; count badge).
The page reports its title to the shell, which sets the browser tab to the record's title.

### 16.4 Command menu (⌘K / Ctrl+K)
Groups: Navigation (the sidebar's links, with their `G x` keys) · Create (same as the New menu) · Records (`/api/v1/search`, debounce 180 ms) · Actions (copy link, keyboard shortcuts).

### 16.5 Keyboard shortcuts
`⌘/Ctrl+K` command menu · `⌘/Ctrl+B` toggle sidebar · `/` focus page search (opens the command menu when the page has none) · `n` new record on the tasks, leads, contacts, organizations and projects lists · `c` new task · `g` then a link's letter goes there (second key within 1.2 s): `d` Today, `a` Attendance, `m` My tasks, `t` Tasks, `p` Projects, `c` Calendar, `o` Organizations, `k` Contacts, `w` Sales workspace, `l` Leads, `e` Deals, `u` Team assignments, `r` Reports, `i` Inbox, `b` Billing; a letter does nothing when the viewer has no such link · `Esc` close sheet/dialog · `?` shortcuts dialog. Ignored while focus is in an editable field, while a dialog is open and with a modifier held.

---

## 17. Pages
Every page: `loading.tsx` skeleton matching layout; `error.tsx` with `ErrorState` + retry; `not-found.tsx`; no-access `ErrorState`; strings via next-intl; URL state via nuqs; `<title>` = `{page} · {appName}`.
Root layout `generateMetadata` sets `icons: { icon: '/api/v1/brand/favicon' }`.

### 17.1 Auth (centered card `max-w-sm`, BrandLogo, appName)
| Route | Content | States |
|---|---|---|
| `/login` | email, password, "Forgot password?" link, submit → `/api/v1/auth/login` | invalid credentials; locked (minutes remaining); deactivated; `?next=` redirect |
| `/forgot-password` | email → `/api/v1/auth/forgot-password` | always "If an account exists, we sent a link" |
| `/reset-password?token=` | new password + confirm (D-46), strength hint → `/api/v1/auth/reset-password` | invalid or expired token |
| `/invite/[token]` | workspace name, role, inviter; name, password, confirm → `/api/v1/invitations/accept` | expired, revoked, already accepted (link to login) |

### 17.2 Onboarding `/onboarding` (owner while `settings.onboardedAt` is empty; others redirect to `/`)
Stepper (vertical left on ≥ md, top on mobile); each step saves on Continue; Back allowed.
1 **Workspace** (required): appName, timezone (default browser), locale, currency, week start.
2 **Branding** (skippable): logo (png/svg/webp ≤ 1 MB), favicon, primary color (hex + 12 presets), radius; live preview of sidebar and button.
3 **Template** (required): cards per template (§18) with modules and stage previews → `applyTemplate`.
4 **Team** (skippable): rows of email + role + group (≤ 20 rows) and group quick-create → invitations.
5 **Lead intake** (skippable, module intake): create form `website`, allowed origins, show endpoint URL, HTML snippet (form + Turnstile widget), fetch snippet, server-key snippet, and the inbound address for alias `leads` (§14.4).
6 **Import** (optional): link to `/settings/import`.
7 **Done**: checklist (sender verified, team invited, intake connected, first record) → sets `onboardedAt` → `/`.

### 17.3 Today `/`
Owners and admins see **Recent activity** for active tenant accounts: **Active now** means a server-timestamped interaction signal within two minutes; **Recently active** covers two to fifteen minutes. Visible, recently used tabs report at most once per minute; hidden or idle tabs stop reporting. Explicit logout clears the signal. The panel ages its labels locally and offers Refresh for a new snapshot; this is not a list of all valid login sessions.

**Currently working on** is an explicit selection, separate from attendance and time entries. Start/Stop is available on assigned open tasks in Today, Tasks and My tasks. Owners and admins see current-day team selections only when the linked task remains open, assigned and readable. Team assignments lists person, task, workflow status, current work, project and due date. Its open count deduplicates shared tasks, includes unassigned work, and refreshes after task changes.
Today starts with a compact **Mark attendance now** control for the authenticated person, including when an owner or manager is viewing team work. It records check-in using the server receipt time and, while checked in, offers check-out and shows the recorded start; a completed session shows its checkout and duration. Check-in and checkout retain separate reported and server-submitted Unix millisecond timestamps.

Today has a personal **My plan today** list for explicit intent, alongside **Needs attention**. Quick-add creates an open task assigned to the actor with no deadline, then adds that task to the actor's plan for the current workspace calendar date. An already assigned open task can also be added or removed from the plan without changing its deadline, assignment, or another assignee's plan. The plan is private by default and stored per user and workspace date; owners and authorized managers may inspect daily plans in the team/person overview, while staff cannot read or write another person's plan. The date is represented as UTC midnight for the workspace calendar date, derived from the workspace timezone.

The personal plan shows a compact preview, allows expansion, and keeps completed entries collapsed. Deadline remains independent: due-today tasks absent from the plan and overdue tasks appear in concise expandable summaries, with overdue work and lead follow-ups under **Needs attention**. There is no later-this-week queue on Today. Counts cover matching records while previews stay capped, and View all opens the matching filtered list.

Owners and managers see permitted team queues and daily plans. Staff see their own assigned tasks and owned leads. A lead needs follow-up when its next action is due by today or it remains in the initial workflow stage. This label does not claim that email reply detection exists. Completed, failed and cancelled workflow stages are excluded.

An empty workspace offers Add your first lead, or Add your first task when CRM is disabled. Existing completed records prevent a false first-run state. Reporting and repeating schedules have secondary links; their detail does not compete with daily actions. [The agency acceptance checklist](ux/agency-daily-work.md) owns the remaining UX and release evidence.

#### Repeating work `/tasks/repeating`
The task workspace includes a Repeating view. Each row represents a current nonterminal schedule carrier, with its context, responsible people, cadence and next scheduled calendar day. A schedule due today shows today. Earlier unfinished occurrences remain in All tasks. Completing a schedule or catching up elapsed periods advances the carrier without duplicating active schedule rows. Add repeating work opens a task form with a monthly cadence selected and requires a due date.

### 17.4 My tasks `/my-tasks`
Header: title, switch "Include tasks I created" (`mine=assigned|created`), quick-add input (title + Enter → task assigned to me, default workflow, no due date).
Sections (collapsible, with counts): Overdue, Today, Next 7 days, Later, No due date. Row: complete checkbox (`completeTask`, optimistic, undo toast 5 s), title (opens `TaskSheet` via `?task=`), context chip (project or related record), `PriorityIcon` (click → select), inline `DateField`, `AvatarStack`.
Empty: "Nothing assigned to you" + New task.

### 17.5 List pages — `/leads`, `/deals`, `/organizations`, `/contacts`, `/projects`, `/tasks`
Tasks include an **Assigned by me** view at `/tasks?view=assigned-by-me`, filtered by the authenticated viewer's recorded assignments and paginated in the database. It shows the responsible person, workflow status, deadline and blocker without requiring a separate management screen.
`PageHeader`: plural label + total · `SavedViewMenu` (default, personal, shared; Save as, Update, Pin) · `ViewSwitcher` (Table | Board; Board only for workflow types) · New button.
`FilterBar`: search (debounce 300 ms) · Stage (multi) · Owner (multi, "Me") · Assignee (where applicable) · Source (leads, deals) · Created date range · Clear. URL keys: `q, stage, owner, assignee, source, from, to, sort, page, view`.
**Table:** checkbox column; columns below; sortable core-field headers; row click → record; sticky header; pagination 50. Selection → `BulkActionBar`: Assign owner, Add assignee, Change stage, Delete (manager_up, `ConfirmDialog`).
**Board:** columns = workflow stages by position; header: color dot, name, count (deals: summed value); terminal columns collapsed to 48 px (vertical label + count) with expand toggle; cards: title, 2 key fields, owner avatar, due or expected close.
Drag between columns → `changeStage` (lead/deal into `done_failure` opens the lost-reason dialog first); drag within a column → `rank`; conflict → toast + refresh.
On touch or coarse pointers and below `md`: drag is disabled; each card shows a `DropdownMenu` "Move to…" listing stages; columns scroll horizontally with snap.
| Type | Default table columns |
|---|---|
| leads | Title, Stage, Owner, Source, Email, Phone, Created |
| deals | Title, Stage, Value, Organization, Owner, Expected close |
| organizations | Name, Website, Owner, Open deals, Updated |
| contacts | Name, Organization, Email, Phone, Owner |
| projects | Name, Stage, Organization, Owner, Target end, Open tasks |
| tasks | Title, Stage, Priority, Assignees, Due, Project/Related |
Empty state per type: the type's sidebar icon, one sentence, New button; leads also link "Connect a website form" (`/settings/intake`).

### 17.6 Record pages — `/leads/[id]`, `/deals/[id]`, `/organizations/[id]`, `/contacts/[id]`, `/projects/[id]`
`RecordPageLayout` header: breadcrumb, inline-editable title, `StageSelect` (workflow types), owner `UserPicker`, actions DropdownMenu.
Body `lg:grid-cols-[1fr_320px]`. **Main** tabs: Activity (default; `CommentComposer` above `ActivityFeed` merged with comments, newest first, 30 + load more) · Tasks (related tasks + add) · Files (`AttachmentList` + upload) · Emails (module mail; thread + compose in Phase 2).
**Aside:** Details (from `Layout.sidebarFields`, inline edit) · Custom fields (`CustomFieldsForm`) · Relations · Meta (created by/at, updated, stage entered, time in stage). Mobile: aside becomes an accordion above the tabs.
| Type | Actions | Relations card | Extra |
|---|---|---|---|
| lead | Convert (`ConvertLeadDialog`: organization existing/new/none, contact existing/new, deal title/value), Mark lost, Delete | Organization, converted deal | Converted banner; stage read-only after conversion |
| deal | Mark won, Mark lost, Delete | Organization, Contacts (add/remove, primary star), Source lead | Value + probability |
| organization | Delete | Contacts, Deals, Projects | — |
| contact | Delete | Organization, Leads, Deals | Copy buttons for email/phone |
| project | Archive, Delete | Organization, Members | Main tabs: Overview (description + activity), Board, List, Timeline (Phase 3), Files |

### 17.7 Task sheet & page
Responsibility controls separate the responsible person, collaborators and watchers. A blocked-work action records the reason and who is needed; clearing it restores the ordinary task presentation without changing its deadline or workflow stage. Read-only watchers see these details without edit controls.
`TaskSheet` (`Sheet side="right"`, `w-[560px]`, full screen on mobile) opens from `?task=<id>` on any page; `/tasks/[id]` renders the same content as a page.
Content: inline title, stage, priority, assignees, start/due, project or related picker, description (markdown-lite textarea + preview toggle), subtasks (list + add + progress x/y), attachments, activity + comments. Footer: Complete/Reopen, Delete (manager_up or creator within 24 h).

### 17.8 Calendar `/calendar`
`CalendarMonth` grid; tasks by `dueAt` (colored by priority), deals by `expectedCloseAt` (scoped). Filters: type, assignee. Click opens the sheet or record. Week start from settings.

### 17.9 Timeline `/timeline` and project Timeline tab (Phase 3)
`GanttView`: rows grouped by project; bars start → due (start defaults to due − 1 day); today marker; week/month zoom; drag/resize → `setTaskDates`; dependencies in Phase 3.

### 17.10 Inbox `/inbox` (Phase 2)
Two panes: thread list (record title, from, subject, time, unread dot) and thread view with reply composer (`sendRecordEmail`). Filters: Assigned to me · All (manager_up) · Quarantined (manager_up).

### 17.11 Notifications
Bell popover only; clicking an item marks it read and navigates.

### 17.12 Settings `/settings/*` (left sub-nav `w-56` on ≥ md; `Select` on mobile)
| Route | Who | Content |
|---|---|---|
| `/settings/general` | owner edits; manager reads | appName, timezone, locale, currency, week start, stalled days |
| `/settings/branding` | owner | logo, favicon, primary color, radius, live preview |
| `/settings/modules` | owner | switches crm/work/intake/mail with dependency notes |
| `/settings/terminology` | manager_up | record type, singular, plural, reset |
| `/settings/members` | manager_up | table: name, email, role, groups, reports to, status; Invite dialog (email, role, groups, reports to); row menu: change role, deactivate/reactivate, resend/revoke invitation |
| `/settings/groups` | manager_up | CRUD groups and members |
| `/settings/workflows` | manager_up | tabs per record type; stages with drag order, name, category, color, probability (deals), default; add/delete (delete asks for target stage) |
| `/settings/fields` | manager_up | tabs per record type; drag order; add/edit dialog (label, auto key, type, required, options, visibility, sensitive); hide with confirmation |
| `/settings/views` | manager_up | shared views: rename, set default, delete |
| `/settings/intake` | manager_up | forms table; editor for §10.3 fields; server key generate/revoke (shown once); snippets; last 50 submissions with status |
| `/settings/email` | owner | sender status + verification steps, from name/address, inbound addresses, quarantine list (release/delete), send test email |
| `/settings/notifications` | self | per-type in-app/email switches, digest time |
| `/settings/import` | manager_up | download CSV column templates per record type (core fields + field definitions), import rules (contacts/leads upsert by email; organizations by name), link to Payload admin Import (`@payloadcms/plugin-import-export`, `disableJobsQueue: true`, CSV ≤ 5 MB); imports run through collection hooks (§11.2) |
| `/settings/profile` | self | name, avatar, change password (`/api/v1/auth/change-password`) |

### 17.13 Payload admin `/admin`
Owner/manager only; branded via `admin.components.graphics.Logo/Icon` reading settings; `admin.meta.titleSuffix` = ` · {appName}`; collection groups: People, Records, Configuration, System. For data repair and imports, not daily work.

---

## 18. Vertical templates (`@ops/templates`)
Each template: `key`, `version: 1`, modules, terminology, workflows (stage · category · color [· probability]), fields, views, sources, lost reasons, `sensitive`.

### 18.1 `agency` (first customer: Acme Agency)
Modules: crm, work, intake, mail. Terminology: defaults. `sensitive: false`.
| Workflow | Stages |
|---|---|
| lead | New · open · blue / Contacted · active · amber / Qualified · active · violet / Converted · done_success · green / Disqualified · done_failure · red |
| deal | Discovery · active · blue · 10 / Proposal sent · active · amber · 40 / Negotiation · waiting · violet · 70 / Won · done_success · green · 100 / Lost · done_failure · red · 0 |
| project | Planned · backlog · gray / In progress · active · blue / On hold · waiting · amber / Delivered · done_success · green / Cancelled · cancelled · gray |
| task | Backlog · backlog · gray / To do · open · blue / In progress · active · amber / Review · waiting · violet / Done · done_success · green |
Fields: lead `service` (select: Website, SEO, Social media, Design, App development, Ads), `budget` (select: Under $1k, $1k–5k, $5k–20k, $20k+); deal `serviceLines` (multiSelect, same options); project `retainer` (checkbox), `department` (select: Design, Development, Social, SEO).
Views: Leads table (non-terminal stages, default), Deals board (default), Projects board, Tasks board; shared "Unassigned leads" (`ownerId` not exists).
Sources: Website form, Referral, Ads, Social, Email, Phone/walk-in. Lost reasons: Budget, Timing, No response, Chose competitor, Not a fit.

### 18.2 Other templates (built when a client needs them, D-48)
| Key | Terminology | Lead stages | Deal-equivalent stages | Custom fields | sensitive |
|---|---|---|---|---|---|
| `legal` | deal→Matter, organization→Firm client, project→Case file | New · open / Consultation booked · active / Consulted · waiting / Retained · done_success / Declined · done_failure | Intake · open / Treatment · active / Records requested · waiting / Attorney review · active / Settled · done_success / Closed, no recovery · done_failure | lead `caseType` (select, sensitive), `incidentDate` (date, sensitive), `language` (select en/es) | true |
| `home-inspection` | deal→Booking, project→Inspection | New · open / Quoted · active / Booked · done_success / Lost · done_failure | Scheduled · open / Inspected · active / Report sent · done_success / Cancelled · cancelled | `propertyAddress` (text), `inspectionType` (select), `sqft` (number) | false |
| `health` | deal→Appointment, contact→Client | New · open / Contacted · active / Booked · done_success / Not booked · done_failure | Scheduled · open / Attended · done_success / No-show · done_failure / Cancelled · cancelled | `serviceType` (select), `preferredLocation` (select); no clinical fields allowed | true |
| `accounting` | deal→Engagement | New · open / Discovery call · active / Proposal · waiting / Engaged · done_success / Lost · done_failure | Onboarding · open / In progress · active / Filed · done_success | `entityType` (select), `taxYear` (number) | false |
| `real-estate` | deal→Transaction, contact→Client | New · open / Contacted · active / Showing · active / Offer · waiting / Closed · done_success / Lost · done_failure | same as lead flow after Offer | `side` (select buyer/seller), `budget` (currency), `area` (text) | false |
| `travel` | deal→Trip | New · open / Quoted · active / Booked · done_success / Lost · done_failure | Planning · open / Confirmed · active / Travelled · done_success / Cancelled · cancelled | `destination` (text), `travelDates` (text), `travellers` (number) | false |
| `education` | deal→Enrollment | Inquiry · open / Applied · active / Enrolled · done_success / Not enrolled · done_failure | Registered · open / Attending · active / Completed · done_success / Withdrawn · cancelled | `program` (select), `startTerm` (select) | false |
Colors for other templates: open blue, active amber, waiting violet, done_success green, done_failure red, cancelled gray, backlog gray. Project and task workflows: same as `agency`.

---

## 19. Tenancy, provisioning & deployment

### 19.1 `tenants/<slug>.jsonc` (zod-validated)
```jsonc
{
  "slug": "example", "displayName": "Acme Agency", "host": "example.<PLATFORM_DOMAIN>", "hostType": "platform",   // "platform" (default) | "custom" (D-49)
  "template": "agency", "timezone": "America/New_York", "locale": "en", "currency": "USD",
  "owner": { "email": "<owner email>", "name": "<owner name>" },
  "email": { "fromName": "Acme Agency", "fromAddress": "no-reply@notify.<PLATFORM_DOMAIN>", "inboundDomain": "in.<PLATFORM_DOMAIN>", "inboundLocalPrefix": "example--" },
  "d1": { "name": "ops-example", "id": "<written by provision>" },
  "r2": { "bucket": "ops-example" },
  "rateLimitNamespaces": { "intake": "1001", "auth": "1002" },   // unique positive integers per account: 1000 + deployOrder*10 + n
  "intake": { "allowedOrigins": ["https://www.example.com", "https://web.example.com"], "turnstileHostnames": ["www.example.com", "web.example.com"] },
  "deployOrder": 0
}
```

### 19.2 `scripts/gen-wrangler.ts`
Generates `apps/web/wrangler.jsonc`: base config (main `worker.ts`, `compatibility_date` from the template, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, assets `.open-next/assets`, observability enabled) with **no** tenant bindings,
and one `env.<slug>` per tenant: `name: ops-<slug>`, `routes: [{ pattern: host, custom_domain: true }]`, `d1_databases` (binding `D1`), `r2_buckets` (binding `R2`), `send_email: [{ name: "EMAIL" }]`,
`services: [{ binding: "WORKER_SELF_REFERENCE", service: "ops-<slug>" }]`, `ratelimits` (`RATE_LIMIT_INTAKE`, `RATE_LIMIT_AUTH` with the tenant namespaces), `vars`, `triggers.crons: ["*/15 * * * *"]`.
Also generates `apps/mail-router/wrangler.jsonc` with one service binding `TENANT_<SLUG>` per platform-hosted tenant.

### 19.3 `scripts/provision-tenant.ts <slug>` (idempotent; each step checks current state first)
1 validate `tenants/<slug>.jsonc` · 2 `wrangler d1 create ops-<slug>` → write id · 3 `wrangler r2 bucket create ops-<slug>` · 4 `gen-wrangler` ·
5 write a temporary JSON of generated secrets (`PAYLOAD_SECRET`, `INTERNAL_SECRET`, `TENANT_SECRET` = 32 random bytes base64url; `TURNSTILE_SECRET` from input) and run `wrangler secret bulk <file> --env <slug>`; delete the file ·
6 `pnpm --filter web exec payload migrate` with `CLOUDFLARE_ENV=<slug>` (remote bindings) · 7 `opennextjs-cloudflare deploy --env=<slug>` from the existing build ·
8 seed via internal authenticated route: settings from the tenant file, `applyTemplate`, owner invitation (email sent) · 9 read Email Service sender status → `senderStatus` ·
10 print the manual checklist: custom domain status; Email Routing subdomain + catch-all (§14.4) with dashboard path; Turnstile widget hostnames; platform-hosted tenants also redeploy `ops-mail-router` ·
11 smoke (`pnpm tenant:smoke <slug>`): `GET /api/v1/health`; `/login` 200; R2 put/get/delete probe via internal route; test email to the owner.

### 19.4 CI (`.github/workflows`)
`ci.yml` (pull requests): `pnpm install --frozen-lockfile` → `pnpm verify`.
`deploy.yml` (tags `v*`): build once → for tenants by `deployOrder`: record a restore point (`wrangler d1 time-travel info ops-<slug> --env <slug>` → bookmark) → migrate → `opennextjs-cloudflare deploy --env=<slug>` → smoke →
on failure: stop the loop; `wrangler rollback --name ops-<slug> --message "<tag> failed smoke"` (code only; rollback keeps bindings and data; ≤ 100 versions back); mark the job failed and print the recorded bookmark. Data restore is never automatic: restoring D1 with `wrangler d1 time-travel restore ops-<slug> --bookmark <bookmark> --env <slug>` is a human-approved runbook step (§0.3). Migrations must stay backward-compatible with the previous code version so a code rollback works without restoring data.

### 19.5 Isolation proof (M1 and M7)
Deploy `staging-a` and `staging-b` from one build; create a record in A; assert B's API and D1 cannot see it; inspect each Worker's bindings (only its own D1/R2); brand strings differ between the two.

---

## 20. Runbook: onboarding a customer tenant (`docs/runbooks/onboarding-customer.md`)
The platform operator owns and runs the platform; customers (agencies and service businesses) are tenants. Acme Agency is the first customer (§20.8) and is onboarded exactly like any other.

### 20.1 Platform prerequisites (platform operator, once; tick in the M8 report)
1 Cloudflare account owned by the platform operator with Workers Paid.
2 `PLATFORM_DOMAIN` registered by the platform operator and active on Cloudflare DNS in that account.
3 Email Sending onboarded for `notify.<PLATFORM_DOMAIN>`; Email Routing subdomain `in.<PLATFORM_DOMAIN>` with a catch-all rule → Worker `ops-mail-router` (§14.4).
4 API token scoped to: Workers Scripts edit, D1 edit, R2 edit, Email Service edit, Email Routing edit, DNS edit (`PLATFORM_DOMAIN` only).
5 GitHub organization of the platform operator with secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
6 One Turnstile widget per customer website group; its secret stored as `TURNSTILE_SECRET_<SLUG>`.

### 20.2 Customer prerequisites (per customer)
1 Owner name and email; team list (name, email, role, group, reports to).
2 Website origins that will submit leads, and access to each site's form handler (repository access or a person who can deploy a change).
3 CSV exports of current records (organizations, contacts, projects, open tasks, recent leads).
4 Branding assets (logo, favicon, primary color) and display name.
5 Template choice (§18); a `sensitive` template requires the privacy ADR (§23) before go-live.

### 20.3 Provision (lead, ~30 min)
Create `tenants/<slug>.jsonc` with `hostType: "platform"` → `pnpm tenant:provision <slug>` → regenerate and deploy `ops-mail-router` (the new slug gets its service binding) → `pnpm tenant:smoke <slug>`.

### 20.4 Customer owner setup (~45 min)
1 Accept the invitation and set a password.
2 Onboarding wizard (§17.2): workspace, branding, template, team, intake, done.
3 Import CSVs in `/admin` → Import using templates from `/settings/import`, in order: organizations → contacts → projects → open tasks → leads.
4 Send a test email from `/settings/email`.

### 20.5 Lead flow cutover (per customer website)
1 Point the site's lead handler at `https://<slug>.<PLATFORM_DOMAIN>/api/v1/intake/<formKey>`: server-to-server with `x-intake-key` (a server key generated in `/settings/intake`), or browser posts with Turnstile.
2 Keep the site's existing notification path during a 7-day overlap.
3 Submit a test lead from each site → it appears in `/leads` with its source and the notification arrives.
4 After 7 clean days, remove the old notification path.

### 20.6 Pilot week (first customer; outcome recorded in `docs/history.md`)
- 100% of website leads land in the app (compare against form submission counts).
- All active projects and open tasks live in the app; no parallel sheet or task tool is updated during the week.
- Every staff member logs in on ≥ 3 of 5 workdays; My tasks is used daily.
- Zero cross-scope visibility bugs; due-soon and overdue notifications verified.
- Friction list collected → orders the Phase 2 backlog.

### 20.7 Rollback
The old notification path stays active until 20.5 step 4, so platform issues never block lead capture. Data restore is never automatic (§19.4; restore steps in `docs/runbooks/rollback.md`).

### 20.8 First customer: Acme Agency
| Item | Value |
|---|---|
| Slug / host | `example` / `example.<PLATFORM_DOMAIN>` |
| Template | `agency`; timezone `America/New_York`; currency USD; locale en |
| Groups | Sales, Design, Development, Social, SEO |
| Intake | form `website`; origins `https://www.example.com`, `https://web.example.com`; inbound alias `leads` |
| Sender | `"Acme Agency" <no-reply@notify.<PLATFORM_DOMAIN>>` (D-41) |
| Lead cutover | `example-laravel` `POST /api/leads` (`routes/web.php`, `routes/api.php`) forwards server-to-server to `https://example.<PLATFORM_DOMAIN>/api/v1/intake/website` with `x-intake-key` stored as a Laravel env secret; the Vue sites posting to `example.com/api/leads` need no redeploy |
| Exports | recent leads from the `marketing@example.com` inbox/Resend logs; active clients, projects, open tasks |

---

## 21. Milestones

### 21.1 Bootstrap commands (M0–M1)
```bash
mkdir ops-platform && cd ops-platform && git init
corepack enable && corepack prepare pnpm@10.34.5 --activate
printf '22\n' > .nvmrc
# create pnpm-workspace.yaml, package.json, .npmrc, tooling/* and eslint.config.js exactly as in §6.8
mkdir -p apps packages/modules packages/adapters tenants scripts docs
pnpm dlx create-payload-app@3.89.0 --help                         # confirm flags before running
pnpm dlx create-payload-app@3.89.0 -t with-cloudflare-d1          # template name verified; create it as apps/web (name "web"), pnpm, no git
# align apps/web dependencies to §4.1 with: pnpm --filter web add -E <package>@<version> …
# add apps/web/worker.ts (§13) and point wrangler "main" at it via scripts/gen-wrangler.ts
mkdir -p packages/ui && cd packages/ui && pnpm dlx shadcn@4.21.0 init && cd ../..
pnpm --filter web exec wrangler types --env-interface CloudflareEnv cloudflare-env.d.ts
```
If `create-payload-app` cannot target `apps/web` directly, generate in a temporary directory and move it; record the procedure in `docs/history.md`.

### 21.2 Milestone table (execute in order; each ends with `pnpm verify` green and a report)
| M | Scope | Acceptance (all must pass) |
|---|---|---|
| **M0 Bootstrap** | §21.1; tooling §6; docs skeleton §7 incl. `docs/spec.md` = this file, ADR-0001/0002; empty packages with READMEs; `ci.yml` | `pnpm verify` green; `check:brand` fails on a planted "frappe" fixture; depcruise fails on a planted `modules → adapters` import; `check:disables` fails on a planted disable; harness self-test §26.9 passes |
| **M1 Spike** | Payload `with-cloudflare-d1` at pinned versions; collections users, groups, organizations, projects, tasks, workflows, activity, attachments, notifications, emailMessages, jobRuns, settings; access per §11.1 for those; minimal shadcn shell; TanStack v9 task table; board with `changeStage`; SVAR Gantt date drag; `worker.ts` `scheduled()` → one reminder email via `EMAIL`; `email()` → stored inbound message; two tenants `staging-a/b` from one build | `docs/reports/m1-spike.md`: bundle size; **startup time vs the 1 s Worker startup limit**; cold p50/p95; route p50/p95; CPU ms; D1 rows read/written per page; migration behavior; transaction result (D-36); `idType: 'uuid'` result; cookie helper name (§12); isolation proof §19.5; email out/in proof; duplicate cron run proof → **GO / FALLBACK** |
| **M2 Kernel + Platform** | §8, §9 with ports and unit tests | coverage thresholds; property tests for `rankBetween`/`rebalance` and `diffFields`; permission matrix test enumerates every §9.10 cell |
| **M3 Payload adapter** | §11 all collections, §11.1 access, §11.2 hooks, repositories, migrations | integration tests on local D1: scope filtering per role for every scoped collection; unique constraints; conflict detection; activity writes; admin-style update violating an invariant is rejected |
| **M4 CRM + Work** | §10.1, §10.2 | T-CRM, T-WORK |
| **M5 UI + pages** | §15, §16, §17 Phase 1 pages (auth, onboarding, dashboard, my tasks, CRM lists/records, projects, tasks, calendar, settings except inbox/email) | T-E2E-1..7; `@axe-core/playwright` reports no serious or critical violations per page; mobile (390 px) screenshots of shell, list, record, sheet attached to report |
| **M6 Intake + Mail** | §10.3, §10.4, §12 auth/intake routes, §13 jobs, §14, `/settings/intake`, `/settings/email`, `apps/mail-router` | T-INTAKE, T-MAIL, T-JOBS, T-E2E-8; real outbound + inbound round-trip on staging |
| **M7 Provisioning + Deploy** | §19 scripts, `deploy.yml`, runbooks | provision `staging-a` from scratch with one command; deploy loop stops on an injected smoke failure and rolls back; rollback runbook executed once |
| **M8 First customer onboarding** | §20 for Acme Agency (§20.8) | platform and customer prerequisites ticked; tenant live; a test lead from each customer site visible |
| **M9 Pilot hardening** | fixes from the first customer's pilot week only | §20.6 criteria met; report |
| **Phase 2** | saved-view polish, bulk actions, Sheets → CSV guide, Inbox page, record email compose, dashboard polish; **LMPM** tenant (`legal`) after a privacy ADR | Definition of Done §23 per feature |
| **Phase 3** | Timeline/Gantt + dependencies, recurring tasks, SLAs, assignment rules, custom-field filtering, FTS5, rich text, transition rules | §23 per feature |
| **Phase 4** | client portal, telephony/WhatsApp, ad-platform lead sync, forecasting, live updates, time tracking, PWA | ADR each |


### 21.3 Work package plans
Columns: WP id · owner · wave (0 = contracts before any worker) · dependencies · objective · write scope (`;`-separated; a trailing `/` means the directory) · acceptance.
These tables are the default decomposition; M2–M9 are provisional until the M1 spike report, after which the lead re-plans (§0.6). Rules: parallel write scopes are disjoint within a wave; worker scopes never overlap lead scopes of the same milestone or §0.5 paths; dependencies always point to earlier waves.
M0 to M3 are complete and summarized in [`docs/history.md`](history.md); their rows are kept as the historical plan and still name the agent harness that was removed on 2026-09-25. From M4 on, milestone outcomes go to `docs/history.md` and there is no separate retro step.

#### M0 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M0-L1 | Lead | 0 | — | Bootstrap per §21.1: root configs and tooling (§6.8), harness config, schemas and templates (§26.2), docs skeleton (§7.1) with `docs/spec.md` and ADR-0001/0002, all package skeletons (package.json, tsconfig.json, src/index.ts, README.md), `apps/mail-router` skeleton, `apps/web` scaffold | `package.json`; `pnpm-lock.yaml`; `pnpm-workspace.yaml`; `.npmrc`; `.nvmrc`; `.prettierrc.json`; `eslint.config.js`; `vitest.config.ts`; `playwright.config.ts`; `tooling/`; `harness/`; `docs/`; `packages/`; `apps/` | `pnpm install --frozen-lockfile` and `pnpm typecheck` succeed |
| M0-W1 | Worker | 1 | M0-L1 | Implement `check-brand`, `check-vocab`, `check-disables`, `check-docs`, `check-size`, `check-scope` scripts (§6.5, §0.7) with unit tests and planted fixtures | `scripts/check-brand.ts`; `scripts/check-vocab.ts`; `scripts/check-disables.ts`; `scripts/check-docs.ts`; `scripts/check-size.ts`; `scripts/check-scope.ts`; `scripts/test/checks/`; `scripts/fixtures/checks/` | `pnpm vitest run scripts/test/checks` passes; each planted fixture makes its check fail |
| M0-W2 | Worker | 1 | M0-L1 | CI workflow running `pnpm install --frozen-lockfile` and `pnpm verify` on pull requests | `.github/workflows/ci.yml` | CI run green on the M0 branch |
| M0-W3 | Worker | 1 | M0-L1 | Core harness scripts §26.10 (`plan`, `brief`, `record`, `retro`, `evals`) with JSON schema validation, parallel-safe attempt files and lesson ids, unit tests | `scripts/harness/`; `scripts/test/harness/` | `pnpm vitest run scripts/test/harness` passes; `pnpm harness:brief M0-W1` prints every §0.5 field |
| M0-L2 | Lead | 2 | M0-W1, M0-W2, M0-W3 | Wire scripts into root `package.json`, run planted-failure acceptance and the §26.9 harness self-test, M0 report, first retro | `package.json`; `docs/reports/`; `harness/selftest/`; `harness/lessons/`; `harness/evals/` | §21.2 M0 row |

#### M1 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M1-L1 | Lead | 0 | — | Spike foundation: align `apps/web` to §4.1, `worker.ts`, `payload.config.ts` (D1, R2, auth §11.2, email adapter stub), remove template sample files, `gen-wrangler.ts` with tenants `staging-a` and `staging-b`, shadcn init + every §15.1 component + tokens §15.2, kernel contracts and minimal kernel lib (Result, DomainError, Clock, Logger), platform contracts (RecordRef, Workflow/Stage, Actor, `changeStage`, `can`, `scopeFilter`, MailSender, UnitOfWork), app layout shell slot | `apps/web/package.json`; `apps/web/worker.ts`; `apps/web/next.config.ts`; `apps/web/open-next.config.ts`; `apps/web/.dev.vars.example`; `apps/web/tsconfig.json`; `apps/web/src/payload.config.ts`; `apps/web/src/collections/`; `apps/web/src/app/(frontend)/`; `apps/web/src/app/my-route/`; `apps/web/src/app/(payload)/`; `apps/web/src/app/layout.tsx`; `apps/web/src/app/(app)/layout.tsx`; `apps/web/src/server/http-policy.ts`; `apps/web/src/server/container.ts`; `apps/web/src/server/session.ts`; `apps/web/src/i18n/request.ts`; `scripts/gen-wrangler.ts`; `tenants/`; `packages/kernel/src/contracts/`; `packages/kernel/src/lib/`; `packages/kernel/src/index.ts`; `packages/platform/src/contracts/`; `packages/platform/src/index.ts`; `packages/ui/package.json`; `packages/ui/components.json`; `packages/ui/src/components/ui/`; `packages/ui/src/styles/`; `packages/ui/src/index.ts`; `pnpm-lock.yaml`; `docs/orchestration/m1/` | `pnpm build` succeeds; `pnpm --filter web exec wrangler types --env-interface CloudflareEnv cloudflare-env.d.ts` succeeds |
| M1-L2 | Lead | 1 | M1-L1 | Spike policy and consistency: `can` + `scopeFilter` (§9.10 subset), FilterNode → Payload Where converter, §11.1 access functions for the spike collections, UnitOfWork adapter with a transaction-support probe (D-36), `changeStage` command | `packages/platform/src/permissions/`; `packages/platform/src/workflows/`; `packages/adapters/payload/src/where/`; `packages/adapters/payload/src/access/`; `packages/adapters/payload/src/uow/`; `packages/adapters/payload/test/uow/` | unit tests pass; probe result written to the M1 plan notes |
| M1-W1 | Worker | 1 | M1-L1 | Spike collections users, groups, organizations, projects, tasks, workflows, activity, attachments, notifications, emailMessages, jobRuns and the settings global, wired to the lead's §11.1 access functions | `packages/adapters/payload/src/collections/` | `pnpm --filter web build` succeeds; collections load in `/admin` on `pnpm dev` |
| M1-W2 | Worker | 1 | M1-L1 | Spike UI: AppShell, AppSidebar, AppHeader, DataTable (TanStack v9), PageHeader, EmptyState, ErrorState, TableSkeleton composites; `/tasks` list page reading tasks through an RSC query | `packages/ui/src/composites/AppShell/`; `packages/ui/src/composites/AppSidebar/`; `packages/ui/src/composites/AppHeader/`; `packages/ui/src/composites/DataTable/`; `packages/ui/src/composites/PageHeader/`; `packages/ui/src/composites/EmptyState/`; `packages/ui/src/composites/ErrorState/`; `packages/ui/src/composites/TableSkeleton/`; `apps/web/src/app/(app)/tasks/page.tsx`; `apps/web/src/app/(app)/tasks/loading.tsx`; `apps/web/src/app/(app)/tasks/error.tsx`; `apps/web/src/server/queries/work/tasks/` | `pnpm typecheck` and `pnpm lint` pass; `/tasks` renders seeded tasks on `pnpm dev` |
| M1-W3 | Worker | 1 | M1-L1 | Spike background work: `dispatchCron`, `bridgeInboundEmail`, `CloudflareMailSender`, `ConsoleMailSender`, internal cron and inbound routes guarded by `x-internal-secret`, one due-soon reminder job with notification dedupe key | `packages/adapters/cloudflare/src/cron/`; `packages/adapters/cloudflare/src/mail/`; `packages/adapters/cloudflare/src/inbound/`; `packages/adapters/cloudflare/test/`; `apps/web/src/app/api/v1/internal/` | unit tests pass; running the job twice creates one notification |
| M1-W4 | Worker | 2 | M1-L2, M1-W2 | Spike board: KanbanBoard composite (pragmatic drag and drop), `/tasks/board` page, `moveTask` server action calling `changeStage` with `expectedUpdatedAt` | `packages/ui/src/composites/KanbanBoard/`; `apps/web/src/app/(app)/tasks/board/`; `apps/web/src/server/actions/work/tasks/moveTask.ts` | drag persists the stage; a stale `expectedUpdatedAt` returns CONFLICT |
| M1-W5 | Worker | 2 | M1-W2 | Spike timeline: GanttView wrapper (SVAR MIT edition), `/timeline` page, `setTaskDates` server action | `packages/ui/src/composites/GanttView/`; `apps/web/src/app/(app)/timeline/`; `apps/web/src/server/actions/work/tasks/setTaskDates.ts` | dragging a bar persists `startAt`/`dueAt` |
| M1-L3 | Lead | 3 | M1-L2, M1-W1, M1-W3, M1-W4, M1-W5 | Integrate: barrels, layout composition, migration, deploy `staging-a` and `staging-b` from one build, isolation proof §19.5, outbound + inbound email proof, D-36 decision | `apps/web/src/migrations/`; `apps/web/src/payload-types.ts`; `apps/web/src/app/(app)/layout.tsx`; `packages/platform/src/index.ts`; `packages/adapters/payload/src/index.ts`; `packages/adapters/cloudflare/src/index.ts`; `packages/ui/src/index.ts`; `docs/decisions/` | both tenants live; isolation and email evidence recorded |
| M1-W6 | Worker | 4 | M1-L3 | Spike tests: permission scope per role on local D1, stale-version conflict, duplicate cron run, Playwright smoke (login, tasks table, board drag, timeline drag) | `packages/adapters/payload/test/spike/`; `tests/e2e/spike/` | `pnpm test` and `pnpm test:e2e --grep spike` pass |
| M1-W7 | Worker | 4 | M1-L3 | Measurements on `staging-a`: `startup_time_ms` from `wrangler versions upload` output (5 uploads); cold first-request latency after each of those 5 deploys; warm p50/p95 over 200 sequential requests for `/login`, `/tasks`, `/api/v1/health` and the board action via `curl -w '%{time_total}'`; CPU time p50/p99 from GraphQL dataset `workersInvocationsAdaptive` (`quantiles { cpuTimeP50 cpuTimeP99 }`, filter `scriptName`); D1 rows read/written from query result `meta`; R2 operations from the probe route; bundle size from `pnpm size` | `scripts/spike/`; `docs/spike-data/` | raw data files committed; re-running the scripts reproduces medians within ±20% |
| M1-L4 | Lead | 5 | M1-W6, M1-W7 | Spike report per §0.9 with GO or FALLBACK, retro | `docs/reports/`; `harness/lessons/`; `harness/evals/`; `docs/decisions/` | §21.2 M1 row |

#### M2 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M2-L1 | Lead | 0 | — | Freeze full platform contracts (§9 types, ports, RecordTypeDefinition, EventBus, UnitOfWork) and kernel signatures (§8) | `packages/platform/src/contracts/`; `packages/kernel/src/contracts/`; `docs/orchestration/m2/` | `pnpm typecheck` |
| M2-L2 | Lead | 1 | M2-L1 | Complete permissions policy §9.10 including sensitive fields and scope extensions | `packages/platform/src/permissions/` | unit tests for every role path pass |
| M2-W1 | Worker | 1 | M2-L1 | Kernel implementations §8 with unit and property tests | `packages/kernel/src/lib/`; `packages/kernel/test/` | kernel coverage 95/90; T-PLAT-13 |
| M2-W2 | Worker | 1 | M2-L1 | Workflows and stages domain + `changeStage` command §9.4 | `packages/platform/src/workflows/`; `packages/platform/test/workflows/` | T-PLAT-1..5 |
| M2-W3 | Worker | 1 | M2-L1 | Record registry §9.1, terminology §9.2, field definitions §9.3, templates schema and `applyTemplate` §9.11 | `packages/platform/src/registry/`; `packages/platform/src/terminology/`; `packages/platform/src/fields/`; `packages/platform/src/templates/`; `packages/platform/test/registry/`; `packages/platform/test/terminology/`; `packages/platform/test/fields/`; `packages/platform/test/templates/` | T-PLAT-6, T-PLAT-11 |
| M2-W4 | Worker | 1 | M2-L1 | Activity §9.5, comments §9.6, attachments domain §9.7, notifications §9.8 | `packages/platform/src/activity/`; `packages/platform/src/comments/`; `packages/platform/src/attachments/`; `packages/platform/src/notifications/`; `packages/platform/test/activity/`; `packages/platform/test/comments/`; `packages/platform/test/attachments/`; `packages/platform/test/notifications/` | T-PLAT-7 |
| M2-W5 | Worker | 1 | M2-L1 | Views and layouts §9.9, settings and brand tokens §9.12, in-process event bus §9.13 | `packages/platform/src/views/`; `packages/platform/src/layouts/`; `packages/platform/src/settings/`; `packages/platform/src/events/`; `packages/platform/test/views/`; `packages/platform/test/settings/`; `packages/platform/test/events/` | T-PLAT-12 |
| M2-W6 | Worker | 2 | M2-L2 | Permission matrix tests enumerating every §9.10 cell plus scope tests | `packages/platform/test/permissions/` | T-PLAT-8, 9, 10, 14 |
| M2-L3 | Lead | 3 | M2-W1, M2-W2, M2-W3, M2-W4, M2-W5, M2-W6 | Review, reconcile, barrels and READMEs, `pnpm verify`, report, retro | `packages/platform/src/index.ts`; `packages/platform/README.md`; `packages/kernel/src/index.ts`; `packages/kernel/README.md`; `docs/reports/`; `harness/lessons/`; `harness/evals/` | §21.2 M2 row |

#### M3 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M3-L1 | Lead | 0 | — | Freeze adapter contracts (repository list, collection naming and field conventions, `registerRecordHooks`, access factory); complete Where converter, UnitOfWork per D-36 and access factory | `packages/adapters/payload/src/contracts/`; `packages/adapters/payload/src/where/`; `packages/adapters/payload/src/uow/`; `packages/adapters/payload/src/access/`; `docs/orchestration/m3/` | `pnpm typecheck`; converter unit tests pass |
| M3-L2 | Lead | 1 | M3-L1 | Auth hooks: `beforeLogin` inactive block, last-active-owner invariant, forgot-password configuration | `packages/adapters/payload/src/hooks/auth/` | unit tests pass (T-AUTH-1, T-AUTH-5 run in M3-W6) |
| M3-W1 | Worker | 1 | M3-L1 | Collections users, groups, invitations, settings global, fieldDefinitions, workflows, savedViews, layouts (§11, §11.1 via access factory) | `packages/adapters/payload/src/collections/people/`; `packages/adapters/payload/src/collections/config/` | `pnpm --filter web build` succeeds |
| M3-W2 | Worker | 1 | M3-L1 | Collections organizations, contacts, leads, deals, sources, lostReasons, projects, tasks | `packages/adapters/payload/src/collections/records/` | `pnpm --filter web build` succeeds |
| M3-W3 | Worker | 1 | M3-L1 | Collections stageTransitions, activity, comments, attachments (R2 upload), notifications, notificationPrefs, intakeForms, intakeSubmissions, emailMessages, jobRuns | `packages/adapters/payload/src/collections/system/` | `pnpm --filter web build` succeeds |
| M3-W4 | Worker | 2 | M3-W1, M3-W2, M3-W3 | Repositories implementing platform and module ports over the Local API, AND-ing scope filters, `overrideAccess: false` | `packages/adapters/payload/src/repositories/` | typecheck; repository unit tests with a fake Payload pass |
| M3-W5 | Worker | 2 | M3-W1, M3-W2, M3-W3 | Record hooks framework §11.2 (validators, activity diffs, stage bookkeeping, `canDelete`) registered for platform validators | `packages/adapters/payload/src/hooks/records/` | unit tests pass |
| M3-L3 | Lead | 3 | M3-L2, M3-W4, M3-W5 | Assemble collections into `payload.config.ts`, generate and apply the migration locally | `apps/web/src/payload.config.ts`; `apps/web/src/migrations/`; `apps/web/src/payload-types.ts`; `packages/adapters/payload/src/index.ts` | `payload migrate` succeeds on local D1 |
| M3-W6 | Worker | 4 | M3-L3 | Integration tests on local D1: scope per role for every scoped collection, unique constraints, conflict detection, activity writes, admin-style invariant violation rejected, T-AUTH-1, T-AUTH-5 | `packages/adapters/payload/test/integration/` | `pnpm test` passes for the adapter project |
| M3-L4 | Lead | 5 | M3-W6 | Review, `pnpm verify`, README, report, retro | `packages/adapters/payload/README.md`; `docs/reports/`; `harness/lessons/`; `harness/evals/` | §21.2 M3 row |

#### M4 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M4-L1 | Lead | 0 | — | CRM and Work contracts: ports, events, zod schemas, record type registration shapes | `packages/modules/crm/src/ports/`; `packages/modules/crm/src/events/`; `packages/modules/crm/src/schema/`; `packages/modules/work/src/ports/`; `packages/modules/work/src/events/`; `packages/modules/work/src/schema/`; `docs/orchestration/m4/` | `pnpm typecheck` |
| M4-L2 | Lead | 1 | M4-L1 | `convertLead` command (§10.1) with unit-of-work and idempotency | `packages/modules/crm/src/conversion/`; `packages/modules/crm/test/conversion/` | T-CRM-1, 2, 4, 7 |
| M4-W1 | Worker | 1 | M4-L1 | CRM domain, commands and queries except conversion (§10.1) | `packages/modules/crm/src/domain/`; `packages/modules/crm/src/commands/`; `packages/modules/crm/src/queries/`; `packages/modules/crm/test/domain/`; `packages/modules/crm/test/commands/` | T-CRM-3, 5, 6 |
| M4-W2 | Worker | 1 | M4-L1 | Work domain, commands and queries (§10.2) | `packages/modules/work/src/domain/`; `packages/modules/work/src/commands/`; `packages/modules/work/src/queries/`; `packages/modules/work/test/` | T-WORK-1..5 |
| M4-W3 | Worker | 2 | M4-L2, M4-W1, M4-W2 | Adapter registrations: record types, module validators into hooks, repositories for module ports | `packages/adapters/payload/src/registrations/`; `packages/adapters/payload/test/registrations/` | integration: creating a lead writes activity; conversion through the adapter passes |
| M4-L3 | Lead | 3 | M4-W3 | Barrels, READMEs, migration if schema changed, `pnpm verify`, history entry | `packages/modules/crm/src/index.ts`; `packages/modules/crm/README.md`; `packages/modules/work/src/index.ts`; `packages/modules/work/README.md`; `packages/adapters/payload/src/index.ts`; `apps/web/src/migrations/`; `docs/history.md` | §21.2 M4 row |

#### M5 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M5-L1 | Lead | 0 | — | UI contracts: composite prop types, nav model builder (modules + permissions + terminology), route map, `ActionResult` and §12.1 error mapping helper, i18n namespace loader, brand token injection | `packages/ui/src/contracts/`; `apps/web/src/app/(app)/layout.tsx`; `apps/web/src/app/layout.tsx`; `apps/web/src/server/container.ts`; `apps/web/src/server/session.ts`; `apps/web/src/server/action-result.ts`; `apps/web/src/i18n/request.ts`; `docs/orchestration/m5/` | `pnpm typecheck` |
| M5-L2 | Lead | 1 | M5-L1 | Auth and invitation routes (§12), password policy D-46, blocked Payload auth routes in `proxy.ts` | `apps/web/src/app/api/v1/auth/`; `apps/web/src/app/api/v1/invitations/`; `apps/web/src/server/http-policy.ts` | T-AUTH-2, 3, 4, 6 |
| M5-W1 | Worker | 1 | M5-L1 | Shell composites §16: AppShell, AppSidebar, AppHeader, BrandLogo, CommandMenu, NotificationBell, keyboard shortcuts | `packages/ui/src/composites/AppShell/`; `packages/ui/src/composites/AppSidebar/`; `packages/ui/src/composites/AppHeader/`; `packages/ui/src/composites/BrandLogo/`; `packages/ui/src/composites/CommandMenu/`; `packages/ui/src/composites/NotificationBell/`; `apps/web/src/i18n/messages/en/shell.json` | nav filtering unit tests pass |
| M5-W2 | Worker | 1 | M5-L1 | Data composites §15.4: DataTable, FilterBar, ViewSwitcher, SavedViewMenu, BulkActionBar, PageHeader, EmptyState, ErrorState, TableSkeleton | `packages/ui/src/composites/DataTable/`; `packages/ui/src/composites/FilterBar/`; `packages/ui/src/composites/ViewSwitcher/`; `packages/ui/src/composites/SavedViewMenu/`; `packages/ui/src/composites/BulkActionBar/`; `packages/ui/src/composites/PageHeader/`; `packages/ui/src/composites/EmptyState/`; `packages/ui/src/composites/ErrorState/`; `packages/ui/src/composites/TableSkeleton/`; `apps/web/src/i18n/messages/en/common.json` | logic unit tests in `src/lib` pass |
| M5-W3 | Worker | 1 | M5-L1 | Record composites §15.4: RecordPageLayout, ActivityFeed, CommentComposer, AttachmentList, CustomFieldsForm, UserPicker, RecordPicker, DateField, MoneyField, StagePill, StageSelect, PriorityIcon, UserAvatar, AvatarStack, MarkdownLite, ConfirmDialog | `packages/ui/src/composites/RecordPageLayout/`; `packages/ui/src/composites/ActivityFeed/`; `packages/ui/src/composites/CommentComposer/`; `packages/ui/src/composites/AttachmentList/`; `packages/ui/src/composites/CustomFieldsForm/`; `packages/ui/src/composites/Pickers/`; `packages/ui/src/composites/Fields/`; `packages/ui/src/composites/Stage/`; `packages/ui/src/composites/Avatars/`; `packages/ui/src/composites/MarkdownLite/`; `packages/ui/src/composites/ConfirmDialog/`; `apps/web/src/i18n/messages/en/record.json` | MarkdownLite escaping tests pass |
| M5-W4 | Worker | 1 | M5-L1 | Work composites: KanbanBoard with touch fallback (D-43), CalendarMonth, TaskSheet | `packages/ui/src/composites/KanbanBoard/`; `packages/ui/src/composites/CalendarMonth/`; `packages/ui/src/composites/TaskSheet/`; `apps/web/src/i18n/messages/en/work-ui.json` | board ordering/column logic unit tests pass |
| M5-W5 | Worker | 1 | M5-L1 | UI routes §12: file upload/download, brand logo and favicon, unread count, search §12.2 | `apps/web/src/app/api/v1/files/`; `apps/web/src/app/api/v1/brand/`; `apps/web/src/app/api/v1/notifications/`; `apps/web/src/app/api/v1/search/`; `apps/web/tests/integration/api/` | out-of-scope download returns 403; search respects scope |
| M5-W6 | Worker | 2 | M5-L2, M5-W1, M5-W2, M5-W3 | Auth pages and onboarding §17.1, §17.2 | `apps/web/src/app/(auth)/`; `apps/web/src/app/(app)/onboarding/`; `apps/web/src/server/actions/onboarding/`; `apps/web/src/i18n/messages/en/auth.json`; `apps/web/src/i18n/messages/en/onboarding.json` | pages render all §17.1 states on `pnpm dev` |
| M5-W7 | Worker | 2 | M5-W1, M5-W2, M5-W3, M5-W4 | Dashboard, My tasks, tasks list/record, calendar §17.3, §17.4, §17.5 (tasks), §17.7, §17.8 | `apps/web/src/app/(app)/page.tsx`; `apps/web/src/app/(app)/my-tasks/`; `apps/web/src/app/(app)/tasks/`; `apps/web/src/app/(app)/calendar/`; `apps/web/src/server/actions/work/tasks/`; `apps/web/src/server/queries/work/tasks/`; `apps/web/src/server/queries/dashboard/`; `apps/web/src/i18n/messages/en/tasks.json`; `apps/web/src/i18n/messages/en/dashboard.json` | pages render seeded data with loading/empty/error states |
| M5-W8 | Worker | 2 | M5-W1, M5-W2, M5-W3, M5-W4 | CRM pages leads, deals, organizations, contacts with ConvertLeadDialog §17.5, §17.6 | `apps/web/src/app/(app)/leads/`; `apps/web/src/app/(app)/deals/`; `apps/web/src/app/(app)/organizations/`; `apps/web/src/app/(app)/contacts/`; `apps/web/src/server/actions/crm/`; `apps/web/src/server/queries/crm/`; `apps/web/src/i18n/messages/en/crm.json` | pages render seeded data; conversion works end to end on `pnpm dev` |
| M5-W9 | Worker | 2 | M5-W1, M5-W2, M5-W3, M5-W4 | Project pages §17.5, §17.6 (project tabs) | `apps/web/src/app/(app)/projects/`; `apps/web/src/server/actions/work/projects/`; `apps/web/src/server/queries/work/projects/`; `apps/web/src/i18n/messages/en/projects.json` | project tabs render seeded data |
| M5-W10 | Worker | 2 | M5-W1, M5-W2, M5-W3 | Settings pages §17.12: general, branding, modules, terminology, members, groups, workflows, fields, views, notifications, profile, import | `apps/web/src/app/(app)/settings/layout.tsx`; `apps/web/src/app/(app)/settings/general/`; `apps/web/src/app/(app)/settings/branding/`; `apps/web/src/app/(app)/settings/modules/`; `apps/web/src/app/(app)/settings/terminology/`; `apps/web/src/app/(app)/settings/members/`; `apps/web/src/app/(app)/settings/groups/`; `apps/web/src/app/(app)/settings/workflows/`; `apps/web/src/app/(app)/settings/fields/`; `apps/web/src/app/(app)/settings/views/`; `apps/web/src/app/(app)/settings/notifications/`; `apps/web/src/app/(app)/settings/profile/`; `apps/web/src/app/(app)/settings/import/`; `apps/web/src/server/actions/settings/`; `apps/web/src/i18n/messages/en/settings.json` | each page enforces its §17.12 "Who" column server-side |
| M5-L3 | Lead | 3 | M5-W5, M5-W6, M5-W7, M5-W8, M5-W9, M5-W10 | Integrate pages into the shell, reconcile duplicates, locale completeness, barrels, `pnpm verify` | `apps/web/src/app/(app)/layout.tsx`; `packages/ui/src/index.ts`; `packages/ui/README.md`; `docs/decisions/` | `pnpm verify` green |
| M5-W11 | Worker | 4 | M5-L3 | E2E T-E2E-1..7, `@axe-core/playwright` checks per page, 390 px screenshots of shell, list, record, sheet | `tests/e2e/app/`; `tests/e2e/a11y/`; `tests/e2e/screenshots/` | `pnpm test:e2e` passes; no serious or critical axe violations |
| M5-L4 | Lead | 5 | M5-W11 | Acceptance review, history entry | `docs/history.md` | §21.2 M5 row |

#### M6 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M6-L1 | Lead | 0 | — | Intake and mail contracts (ports, events, schemas), RecordAddressing interface, job registry interface | `packages/modules/intake/src/ports/`; `packages/modules/intake/src/events/`; `packages/modules/intake/src/schema/`; `packages/modules/mail/src/ports/`; `packages/modules/mail/src/events/`; `packages/modules/mail/src/schema/`; `packages/adapters/cloudflare/src/contracts/`; `docs/orchestration/m6/` | `pnpm typecheck` |
| M6-L2 | Lead | 1 | M6-L1 | Intake security gate (origin allowlist, server keys, Turnstile siteverify, `ratelimits` adapter) and public intake route with CORS | `packages/adapters/cloudflare/src/intake-guard/`; `packages/adapters/cloudflare/src/ratelimit/`; `apps/web/src/app/api/v1/intake/` | T-INTAKE-1, 2, 6, 8 |
| M6-L3 | Lead | 1 | M6-L1 | RecordAddressing HMAC, inbound acceptance rule, `apps/mail-router` Worker | `packages/modules/mail/src/addressing/`; `apps/mail-router/` | T-MAIL-3, 4, 5, 8 |
| M6-W1 | Worker | 1 | M6-L1 | Intake domain: forms, submissions, dedupe, field map, lead creation, notifications (§10.3 minus the security gate) | `packages/modules/intake/src/domain/`; `packages/modules/intake/src/commands/`; `packages/modules/intake/src/queries/`; `packages/modules/intake/test/` | T-INTAKE-3, 4, 5, 7, 9 |
| M6-W2 | Worker | 1 | M6-L1 | Email templates §14.1 in en with snapshot tests | `packages/modules/mail/src/templates/`; `packages/modules/mail/test/templates/` | T-MAIL-1, 9 |
| M6-W3 | Worker | 1 | M6-L1 | Mail domain: system email, inbound receive, quarantine, release, attachments (§10.4 minus addressing) | `packages/modules/mail/src/domain/`; `packages/modules/mail/src/commands/`; `packages/modules/mail/test/commands/` | T-MAIL-6, 7 |
| M6-W4 | Worker | 1 | M6-L1 | Cloudflare mail adapters: CloudflareMailSender error mapping, ResendMailSender (fetch), ConsoleMailSender, `payloadEmailAdapter`, `bridgeInboundEmail`, internal inbound route | `packages/adapters/cloudflare/src/mail/`; `packages/adapters/cloudflare/src/inbound/`; `packages/adapters/cloudflare/test/mail/`; `apps/web/src/app/api/v1/internal/email/` | T-MAIL-2 |
| M6-W5 | Worker | 1 | M6-L1 | Jobs §13: dispatcher windows, `jobRuns`, the six jobs | `packages/adapters/cloudflare/src/cron/`; `packages/adapters/cloudflare/test/cron/`; `apps/web/src/app/api/v1/internal/cron/`; `packages/platform/src/jobs/`; `packages/modules/work/src/jobs/`; `packages/modules/crm/src/jobs/` | T-JOBS-1..3 |
| M6-W6 | Worker | 2 | M6-L2, M6-L3, M6-W1, M6-W3 | Settings pages intake and email §17.12, onboarding intake step | `apps/web/src/app/(app)/settings/intake/`; `apps/web/src/app/(app)/settings/email/`; `apps/web/src/app/(app)/onboarding/steps/intake/`; `apps/web/src/server/actions/intake/`; `apps/web/src/server/actions/mail/`; `apps/web/src/i18n/messages/en/intake.json`; `apps/web/src/i18n/messages/en/email.json` | pages enforce owner/manager access server-side |
| M6-L4 | Lead | 3 | M6-W2, M6-W4, M6-W5, M6-W6 | Integrate, migration, deploy staging, real outbound and inbound round trip, deploy `ops-mail-router` | `apps/web/src/migrations/`; `apps/web/src/payload.config.ts`; `apps/web/src/payload-types.ts`; `packages/modules/intake/src/index.ts`; `packages/modules/intake/README.md`; `packages/modules/mail/src/index.ts`; `packages/modules/mail/README.md`; `packages/adapters/cloudflare/src/index.ts`; `packages/adapters/cloudflare/README.md`; `docs/decisions/` | round-trip evidence recorded |
| M6-W7 | Worker | 4 | M6-L4 | Cross-module tests on the integrated build (T-INTAKE, T-MAIL, T-JOBS end to end) and T-E2E-8 | `tests/integration/intake-mail/`; `tests/e2e/intake/` | `pnpm test` and `pnpm test:e2e --grep intake` pass |
| M6-L5 | Lead | 5 | M6-W7 | Acceptance, history entry | `docs/history.md` | §21.2 M6 row |

#### M7 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M7-L1 | Lead | 0 | — | Tenant zod schema and final `gen-wrangler.ts` (isolation, rate-limit namespaces, mail-router bindings) | `scripts/gen-wrangler.ts`; `scripts/lib/tenant-schema.ts`; `tenants/` | generated configs contain only each tenant's own bindings |
| M7-W1 | Worker | 1 | M7-L1 | `provision-tenant.ts` steps §19.3 with idempotency checks and a `--dry-run` mode; `smoke-tenant.ts` | `scripts/provision-tenant.ts`; `scripts/smoke-tenant.ts`; `scripts/lib/provision/`; `scripts/test/provision/` | dry-run prints every step; re-running skips completed steps |
| M7-W2 | Worker | 1 | M7-L1 | `deploy-tenants.ts`: restore point, migrate, deploy, smoke, stop on failure, rollback | `scripts/deploy-tenants.ts`; `scripts/lib/deploy/`; `scripts/test/deploy/` | injected smoke failure stops the loop and triggers rollback in tests |
| M7-W3 | Worker | 1 | M7-L1 | Runbooks provision-tenant, deploy, rollback, incident, onboarding-customer (§19, §20) | `docs/runbooks/` | `pnpm check:docs` passes |
| M7-L2 | Lead | 2 | M7-W1, M7-W2, M7-W3 | `deploy.yml`; provision `staging-a` from scratch; injected failure drill; rollback drill;, history entry | `.github/workflows/deploy.yml`; `docs/history.md` | §21.2 M7 row |

#### M8 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M8-L1 | Lead | 0 | — | Verify §20.1 platform and §20.2 customer prerequisites, create `tenants/example.jsonc` (platform-hosted), provision, redeploy `ops-mail-router`, smoke | `tenants/example.jsonc`; `docs/orchestration/m8/` | `pnpm tenant:smoke example` passes |
| M8-W1 | Worker | 1 | M8-L1 | Laravel forwarder for `POST /api/leads` (§20.8) on a branch of the `example-laravel` repository, with a feature test against a mocked intake endpoint | `external:example-laravel/routes/web.php`; `external:example-laravel/routes/api.php`; `external:example-laravel/tests/Feature/LeadForwardTest.php` | Laravel feature test passes |
| M8-W2 | Worker | 1 | M8-L1 | Transform the first customer's CSV exports into the `/settings/import` templates with a validation report, in a private workspace that is never committed | `external:onboarding-workspace/example/` | row counts match the source; validation errors listed or zero |
| M8-L2 | Lead | 2 | M8-W1, M8-W2 | Deploy the forwarder, run imports in `/admin`, test a lead from each site, go-live, history entry | `docs/history.md` | §21.2 M8 row |

#### M9 work packages
| WP | Owner | Wave | Depends | Objective | Write scope | Acceptance |
|---|---|---|---|---|---|---|
| M9-L1 | Lead | 0 | — | Triage the pilot friction list into fix WPs `M9-W1a`, `M9-W1b`, … (fixes only, no new features) with disjoint scopes, recorded in the M9 plan | `docs/history.md` | every fix task names its owned files and acceptance command |
| M9-W1 | Worker | 1 | M9-L1 | Execute the fix WPs `M9-W1a…` exactly as written in the M9 task list, one worker per fix WP | `(per fix task)` | each fix WP's acceptance commands |
| M9-L2 | Lead | 2 | M9-W1 | Verify §20.5 criteria, final, history entry | `docs/history.md` | §21.2 M9 row |

### 21.4 Open design items (resolved by the named WP, recorded in the decision register)
| Item | Resolved in | Question |
|---|---|---|
| Job pagination | M6-L1 | Cursor per job stored in `jobRuns` (last processed `(updatedAt, id)`), ordering, and resume after partial runs so batches of 200 never skip or repeat records |
| Mail-router secret handling | M6-L3 | Per-tenant internal secrets held by the router versus per-tenant signed forwarding, limiting what a compromised router exposes |
| Durable event outbox | not planned | Revisit only if production shows dropped side effects (D-47) |

---

## 22. Test catalog
**T-PLAT** 1 `changeStage` same stage → no writes · 2 CONFLICT on stale `updatedAt` · 3 duration computed · 4 terminal category sets/clears `closedAt` via module hook · 5 workflow invariants · 6 `validateCustomData` rejects unknown/invalid · 7 `notify` dedupe · 8 full permission matrix · 9 staff scope includes transitive reports (depth 5) and excludes peers · 10 inactive actor forbidden · 11 `applyTemplate` idempotent · 12 `brandTokens` contrast ≥ 4.5 · 13 `rankBetween` ordering + `rebalance` property · 14 sensitive field hidden from staff.
**T-CRM** 1 convert creates/links org, contact, deal and marks lead · 2 second convert → ALREADY_DONE · 3 contact dedupe by email · 4 custom-field intersection copy · 5 lost requires reason · 6 staff cannot convert out-of-scope lead · 7 injected failure after deal creation leaves no partial state, or retry completes idempotently.
**T-WORK** 1 My tasks buckets across timezone and DST boundaries · 2 subtask depth limit · 3 parent completion blocked by open children · 4 rank move within/between columns and rebalance · 5 `completedAt` set/cleared.
**T-AUTH** 1 inactive user login denied (`beforeLogin`) · 2 lockout after 5 attempts · 3 password policy on reset, accept, change · 4 blocked Payload auth routes return 404 · 5 last active owner cannot be demoted · 6 expired/revoked invitation rejected.
**T-INTAKE** 1 disallowed origin → 403 · 2 Turnstile failure → 403 · 3 missing email and phone → 400 · 4 duplicate same day → `duplicate`, no second lead · 5 field map to custom field · 6 rate limit → 429 · 7 email alias creates lead · 8 server key skips origin/Turnstile · 9 payload values absent from logs.
**T-MAIL** 1 template html+text snapshots per locale · 2 unverified sender falls back to platform sender · 3 inbound token routes to record · 4 unknown sender quarantined · 5 forged token rejected · 6 attachment size cap · 7 duplicate `messageId` ignored · 8 mail-router rejects unknown slug and forwards known slug · 9 sensitive template bodies contain no field values.
**T-JOBS** 1 each job run twice in one window → single effect · 2 batch of 200 continues next run · 3 overdue fires only after 09:00 tenant time.
**T-E2E** 1 owner invitation → set password → onboarding complete · 2 org/contact/lead → convert → deal dragged to Won · 3 project → task → assign staff → staff completes it in My tasks · 4 comment @mention → bell → navigate · 5 attachment upload/download; staff out of scope gets 403 · 6 staff opening another team's lead sees no-access state · 7 manager cannot open `/settings/branding` · 8 intake submission appears in leads with notification.
**T-DEPLOY** 1 `check:brand` on build output · 2 isolation §19.5 · 3 health reports version + migration · 4 cron fires (Workers logs) · 5 email arrives · 6 R2 round-trip.

---

## 23. Definition of Done (every feature)
Schema and domain model · commands/queries with `Result` errors · server authorization with scope tests · UI loading/empty/error/no-access states · activity/audit decision documented ·
i18n keys in every enabled locale (Phase 1: en) · terminology respected · white-label tokens respected · mobile layout checked · tests (unit/integration/E2E as applicable) · §6 gates green · §7 docs updated (README public API; ADR when a decision is made) ·
no brand or vertical strings in core · milestone report entry.
**Sensitive templates (`legal`, `health`):** sensitive fields manager_up only; attachment downloads logged; no field values in logs or emails; retention ADR before the first sensitive tenant goes live.

## 24. Observability & security baseline
Logs: JSON `{ level, msg, tenant, requestId, route, actorId?, durationMs, error? }` through the `Logger` port with `redact()`; never log passwords, tokens, cookies, intake payloads or email bodies.
Workers observability on; `/api/v1/health` returns version and migration. Track request/error rate, p95, D1 rows, job results, email failures, intake rejections.
Security: CORS only on intake for allowlisted origins; Payload CSRF origins = tenant host; cookies per D-38; lockout per D-38; password policy D-46;
rate limits via `ratelimits` bindings on `/api/v1/auth/*`, `/api/v1/intake/*`, `/api/v1/invitations/accept` (Payload lockout protects `/api/users/login` used by the admin; zone WAF rules optional for custom-domain zones);
Turnstile on web intake; upload mime/size allowlist; per-object authorization on downloads; GraphQL off; depth caps; security headers on every response: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` and a restrictive `Permissions-Policy`;
least-privilege API tokens; secrets only in Wrangler and GitHub secrets.

## 25. Existing material (internal code; verify APIs before reuse)
- `example-projects/fasttrack/apps/platform-web` (Vitest/Playwright/ESLint patterns).
- Lead flows to migrate: `example-laravel/routes/web.php` + `routes/api.php` (`/api/leads`), `web-*-vue` forms posting to it, `acme-cpa-laravel` and `homebase-lara` contact controllers, `lmpm/lib/google-sheets.ts`, `lmpm/app/api/partnership-lead/route.ts`.
- Behavior references (study only, no code): Frappe CRM sparse clone in the session scratchpad `frappe-crm/` (commit 2f6435d); Twenty, Plane, Huly, Corteza repositories (links in §27).


---

## 26. Agent tooling
Agents get better through what they are given, not through records of what they did.
- **`AGENTS.md`**: the map of the codebase, the dependency rule, golden examples, commands and known pitfalls. Kept short; a pitfall is added when it would have prevented a real defect.
- **Task skills** in `.claude/skills/`: `add-use-case`, `add-record-surface`, `fix-bug` and `ui-from-reference`, each pointing to real files to copy.
- **Fast loop:** formatting and lint fixes run automatically after each edit; `pnpm verify:fast` covers format, typecheck, lint and changed unit tests; full `pnpm verify` runs in CI and before a merge.
- **Lessons:** a defect found in review becomes a failing product test, a lint rule, or one line in `AGENTS.md`. Never a separate process record.

## 27. Reference library
**Cloudflare:** [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [D1 Wrangler commands](https://developers.cloudflare.com/d1/wrangler-commands/) · [R2 Wrangler commands](https://developers.cloudflare.com/r2/reference/wrangler-commands/) · [Rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/) · [Workers Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/) · [Rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) · [Email Service Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) · [Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/) · [Email Service limits](https://developers.cloudflare.com/email-service/platform/limits/) · [Email subdomains](https://developers.cloudflare.com/email-service/configuration/subdomains/) · [Turnstile server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) · [Querying Workers metrics (GraphQL)](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/) · [Payload on Workers architecture](https://blog.cloudflare.com/payload-cms-workers/)
**OpenNext:** [Cloudflare adapter](https://opennext.js.org/cloudflare) · [Custom worker](https://opennext.js.org/cloudflare/howtos/custom-worker)
**Payload:** [Repository](https://github.com/payloadcms/payload) · [License](https://github.com/payloadcms/payload/blob/main/LICENSE.md) · [SQLite/D1 adapter](https://payloadcms.com/docs/database/sqlite) · [Storage adapters](https://payloadcms.com/docs/upload/storage-adapters) · [Authentication](https://payloadcms.com/docs/authentication/overview) · [Auth emails](https://payloadcms.com/docs/authentication/email) · [Collection hooks](https://payloadcms.com/docs/hooks/collections) · [Email](https://payloadcms.com/docs/email/overview) · [Jobs queue](https://payloadcms.com/docs/jobs-queue/queues) · [Import/export plugin](https://payloadcms.com/docs/plugins/import-export) · [Templates](https://github.com/payloadcms/payload/tree/main/templates)
**UI:** [shadcn/ui](https://ui.shadcn.com/docs) · [shadcn sidebar](https://ui.shadcn.com/docs/components/sidebar) · [shadcn data table](https://ui.shadcn.com/docs/components/data-table) · [Base UI default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default) · [TanStack Table](https://tanstack.com/table/latest/docs/framework/react) · [Pragmatic drag and drop](https://github.com/atlassian/pragmatic-drag-and-drop) · [SVAR React Gantt](https://svar.dev/react/gantt/) · [Lucide icons](https://lucide.dev/icons/)
**Behavior references (study only, never copy):** [Frappe CRM](https://github.com/frappe/crm) · [Frappe license and trademark](https://docs.frappe.io/legal/others/license-and-trademark) · [Twenty](https://github.com/twentyhq/twenty) · [Plane](https://github.com/makeplane/plane) · [Huly](https://github.com/hcengineering/platform) · [Corteza](https://github.com/cortezaproject/corteza)

## Verification of this plan
The plan is satisfied when every acceptance row in §21.2 passes with evidence recorded in `docs/history.md`. The M1 spike report is the first hard gate (GO / FALLBACK).
