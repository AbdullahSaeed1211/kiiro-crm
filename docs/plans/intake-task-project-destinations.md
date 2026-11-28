# Intake task and project destinations

**Status: proposal; no code changed.** An intake form creates a lead and nothing else. This plan lets a manager choose, per form, to create a task or a project, with or without a companion lead. Existing forms keep creating leads exactly as they do now. [Spec §10.3](../spec.md#103-intake-opsmodule-intake) says a task or project destination needs its own contract and authorization rules before implementation; this document is that contract in proposal form, and the spec changes only when the owner accepts it.

## Summary

- A form gets a destination: `lead` (the default), `task` or `project`. A task or project form can also create a companion lead.
- The destination, and every identifier the created record points at (project, assignee, group, organization, workflow stage), is fixed by the manager when the form is saved. A public submitter supplies text, a priority choice and a date, never an identifier.
- A task with no assignee, no project and no group is a pool task: agent members can read and claim it, human staff cannot, and owners and managers see it through their normal access.
- Idempotency extends the existing recovery protocol: the submission row is written first, then each destination record is created under a unique key derived from the submission, so a retry or a race returns the first record.
- The smallest first slice is a task destination on hosted and server-key forms, with an assignee or the pool queue, and no companion lead, project destination or management API.

## Current behaviour

### Layering and where a lead is composed today

Dependency rules live in `tooling/depcruise/.dependency-cruiser.cjs`: the rule `modules-no-cross` forbids one module importing another, and `AGENTS.md` says only `apps/web` and the adapters compose modules.

- `packages/modules/intake/src/contracts.ts` defines `IntakeForm` (with `targetRecordType: 'lead'`), the `IntakeStore` port (`createLead`, `addComment`, `notify`, `insertSubmission`, `findByDedupeKey`) and the rate-limit and Turnstile ports. It imports nothing from `modules/crm` or `modules/work`.
- `packages/modules/intake/src/submit.ts` (`submitIntake`) runs the gates in order: active form, rate limit, channel check (server key, or exact origin plus Turnstile, or the email channel), payload validation, dedupe lookup, then insert the submission row and call `store.createLead`.
- `packages/modules/intake/src/domain.ts` holds the pure mapping `mappedLead(form, payload)`, `titleOf`, `mappedScheduleItems` and `intakeDedupeKey`.
- `packages/adapters/payload/src/repositories/intake-store.ts` (`createIntakeStore`) implements the port. `createLead` writes through Payload with `overrideAccess: true`, maps domain keys through `toCrmData` from `repositories/crm/record-codecs`, sets the starting stage from the first lead workflow, and guards the write with the unique `intakeSubmissionId` on `leads` (`insertUnique` in `repositories/unique-insert.ts`). It imports only the `CrmDrafts` type from `@ops/module-crm`.
- `packages/adapters/cloudflare/src/intake/request.ts` (`handleIntakeRequest`) parses the body, applies the 16 KB bound and calls `submitIntake`.
- `apps/web/src/server/api/routes/intake/[formKey]/route.ts` is the composition root for the public endpoint: it loads the form and settings, builds the store with `createIntakeStore`, the rate limiter, the Turnstile verifier and the hosted-origin allowance, then calls `handleIntakeRequest`. `apps/web/src/app/api/v1/intake/[formKey]/route.ts` re-exports it.

So today composition is: module defines the port and the rules, the Payload adapter implements the write, `apps/web` wires them. No module calls another module.

### Form model, UI and actions

- `packages/adapters/payload/src/collections/intake.ts` defines `intakeForms` (`targetRecordType` is a select with the single option `lead`, `fieldMap`, `formFields`, routing defaults, `allowedOrigins`, `requireTurnstile`, `serverKeyHashes`) and `intakeSubmissions` (`recordType` select with the single option `lead`, `recordId`, unique `dedupeKey`, index on `form` and `receivedAt`).
- `toIntakeForm` in `packages/adapters/payload/src/repositories/intake-submission-store.ts` always returns `targetRecordType: 'lead'`, and returns `undefined` (form not found) when `formFields` fails `formFieldsSchema`.
- `targetRecordType` was created as `text DEFAULT 'lead' NOT NULL` in `apps/web/src/migrations/20260914_101142_m3_completion.ts`, so widening the allowed values needs no DDL.
- `apps/web/src/server/actions/settings/intake.ts` (`createIntakeForm`, `updateIntakeForm`, `saveIntakeFormFields`, `rotateIntakeServerKey`) and `intake-field-map.ts` (`saveIntakeFieldMap`) require the owner or manager role. The allowed map targets come from `loadIntakeTargets` in `apps/web/src/server/queries/settings/intake-targets.ts`, which lists lead fields, lead custom fields and `ignore`.
- The editor lives under `apps/web/src/app/(app)/settings/intake/`; routing defaults and server keys sit inside an "Advanced settings" `<details>` in `intake-advanced-settings.tsx`.
- No `/api/v1/intake-forms` route exists in this repository yet; the companion work adds it.

### Access and abuse controls today

- Rate limit: `RATE_LIMIT_INTAKE`, 10 requests per 60 seconds, keyed by hashed IP and form key (`scripts/gen-wrangler.ts`, `submitIntake`). The limiter fails closed (`packages/adapters/cloudflare/src/intake/rate-limit.ts`).
- Web channel: exact origin allowlist; Turnstile in production or when `requireTurnstile` is set. Server channel: an `x-intake-key` whose SHA-256 is in `serverKeyHashes` skips origin and Turnstile (`submit.ts`). Payload cap 16 KB; an email or phone is required (`domain.ts`, `validateIntakePayload`).
- Hosted forms may post from the app's own origin (`withHostedOrigin` in the route file).
- An authenticated sales actor submitting a hosted form owns the lead and gets a separate dedupe namespace (`authenticatedSalesActor` in the route file).
- A lead from a submission reuses an existing lead with the same normalized email or phone (`findLeadByContact` in `intake-lead-matching.ts`).

### Task rules the destination must respect

- Pool task: [spec §9.10](../spec.md#910-permissions-pure-policy) and `POOL_TASK` in `packages/adapters/payload/src/access/spike-access.ts` define it as a task with no project, no group and either no responsible person or a held queue lease. Only agent members get this read branch; owner-only tasks stay hidden. `docs/guides/agents.md` repeats that human staff never see pool tasks.
- Claimable: `claimable` in `packages/modules/work/src/domain/queue.ts` requires not owner only, not blocked, and, for an unassigned task, a `backlog` or `open` stage category. [Spec §10.2](../spec.md#102-work-opsmodule-work) describes claiming and leases.
- System writes: the tasks collection hooks in `packages/adapters/payload/src/collections/tasks.ts` accept a write with no request user (`enforceTaskProfile` returns early) and then set `assignedById` to null (`enforceTaskResponsibility`). `validateActiveParticipants` still rejects inactive participants. Monthly work already creates tasks this way in `repositories/monthly-design-tasks.ts`.
- Request key: tasks have a unique, write-once `requestKey` (`systemKeyFields` in `tasks.ts`, migration `20261129_090000_task_request_key.ts`), and `createOrLoseRace` in `repositories/task-request-key.ts` returns the first task when a concurrent create loses the unique index.
- `createTask` and `createProject` in `packages/modules/work/src/commands/` need an authenticated `Actor` and `can` checks, so a public submission cannot call them.

## Proposal

Everything below is proposed.

### 1. Composition and the layering constraint

Keep the current shape and extend it; do not make `module-intake` import `module-work`.

1. `module-intake` owns the destination contract: new types `IntakeTaskDraft` and `IntakeProjectDraft` (plain domain keys: title, description, priority, `dueAt`, `startAt`, `assigneeId`, `projectId`, `groupId`, `organizationId`, `ownerOnly`, `intake` provenance) and new `IntakeStore` methods `createTask(draft, key)` and `createProject(draft, key)`. Pure mapping functions `mappedTask` and `mappedProject` sit beside `mappedLead` in `domain.ts`.
2. `adapters/payload` implements the methods in `intake-store.ts`. It already imports `@ops/module-crm` types and `monthly-design-tasks.ts` already imports `@ops/module-work` types, so the adapter converts an `IntakeTaskDraft` into a `TaskDraft` and writes it with `taskData` (`task-write-data.ts`), `createAsSystem` (`local-api.ts`) and `createOrLoseRace`. The adapter is the only place two domains meet.
3. `submitIntake` becomes destination-aware: after the submission row is accepted, it asks a small pure planner, `destinationsOf(form)`, for an ordered list (lead first when a companion lead exists, then the task or project) and creates each through the store. The task gets `relatedType: 'lead'` and `relatedId` of the companion lead, using the existing `relatedType` and `relatedId` task fields.
4. `apps/web` route composition does not change shape: it already hands `createIntakeStore` to `handleIntakeRequest`.

Why not call `createTask`: it needs an actor and per-user `can` checks, and inventing a fake actor for the public would let the permission model stand in for a trust decision. Instead, authorization happens when a manager saves the form (the manager is the actor, using the existing `requireRole('owner', 'manager')` actions), and the submit path only writes what that saved form allows.

```mermaid
flowchart LR
  Public["Public submitter"] --> Route["apps/web intake route<br/>composition root"]
  Route --> Cf["adapters/cloudflare<br/>handleIntakeRequest"]
  Cf --> Submit["module-intake<br/>submitIntake + destinationsOf"]
  Submit -->|"IntakeStore port"| Store["adapters/payload<br/>createIntakeStore"]
  Store --> Leads["leads"]
  Store --> Tasks["tasks"]
  Store --> Projects["projects"]
  Store --> Ledger["intakeSubmissions"]
```

### 2. Data model and backwards compatibility

Form fields:

| Field                                | Shape and default                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `targetRecordType` (existing column) | select `lead`, `task`, `project`; default `lead`. No DDL, because the column is plain text.                                                             |
| `alsoCreateLead`                     | checkbox, default false; meaningful only for `task` and `project`.                                                                                      |
| `destinationConfig`                  | nullable JSON validated by a zod schema exported from `module-intake`, the way `formFieldsSchema` validates `formFields`. Null for every existing form. |

`destinationConfig` for a task: `assigneeId` (optional, must be an active user), `projectId` (optional), `groupId` (optional), `defaultPriority`, `ownerOnly`, `dailyCap`. For a project: `ownerId`, `organizationId`, `memberIds`, `dailyCap`. The schema is `strict`, so unknown keys are rejected at save time.

Submission ledger: add `companionRecordId` (text, nullable) for the companion lead, widen `recordType` to `lead`, `task`, `project`. `recordType` and `recordId` stay the primary record.

Projects: add a unique, nullable `intakeSubmissionId` column, mirroring the lead column from `20261020_213831_intake_lead_recovery.ts`. Tasks need no new column; `requestKey` already exists.

Migration shape: one file in `apps/web/src/migrations/`, registered in `apps/web/src/migrations/index.ts`, additive only.

```
ALTER TABLE intake_forms ADD COLUMN destination_config text
ALTER TABLE intake_forms ADD COLUMN also_create_lead integer DEFAULT 0 NOT NULL
ALTER TABLE intake_submissions ADD COLUMN companion_record_id text
ALTER TABLE projects ADD COLUMN intake_submission_id text
CREATE UNIQUE INDEX projects_intake_submission_id_idx ON projects(intake_submission_id)
```

Compatibility rules:

- Existing rows keep `targetRecordType = 'lead'`, `alsoCreateLead = 0` and a null config, and the lead path is untouched, so every existing form creates leads exactly as now.
- `toIntakeForm` decodes the destination and returns `undefined` for an unknown value or an invalid config, so a malformed form answers 404 rather than silently creating a lead. This matches how an invalid `formFields` already behaves.
- Rollback hazard: code from before this change forces `targetRecordType: 'lead'` in `toIntakeForm`, so rolling the code back while a task form is active would turn it into a lead form. The rollback runbook step is to deactivate every non-lead form first.
- The submission payload column keeps the wrapped recovery marker (`__opsIntakeStorage`), so recovery stays version 1 and existing rows replay unchanged.

### 3. Field mapping

Map targets depend on the destination. `loadIntakeTargets` returns the list for the form's destination, and `saveIntakeFieldMap` validates against it as it does today.

| Task target        | Rule                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`            | Mapped answer, else `titleOf(payload)`, else the form name; trimmed and cut to the task title limit (`TASK_TITLE_MAX`).                         |
| `description`      | Mapped answer first, followed by a "Submitted by" line (name, email, phone) and a block of every unmapped answer under its question label.      |
| `priority`         | A `select` question whose options are exactly `none`, `low`, `medium`, `high`, `urgent`; anything else falls back to `defaultPriority`.         |
| `dueAt`, `startAt` | A `datetime` answer as Unix milliseconds, validated like `nextActionAt` (`isUnixTimestamp`); a bad value fails validation, never a silent skip. |
| `ignore`           | Answer kept only in the submission ledger.                                                                                                      |

Not mappable from an answer: assignee, project, group, organization, owner-only flag, workflow stage. They come from `destinationConfig`. A submitter who could name a project or person could probe which identifiers exist and drop work into another client's project. A later slice may add a routing question: a select whose options the manager maps to configured targets, so the submitter picks a label, never an id.

Project targets: `name` (from `title` or the form name), `description`, `startAt`, `targetEndAt`; `organizationId` and `ownerId` come from the config only.

Unmatched answers are kept in three places: the immutable `intakeSubmissions.payload` (spec §10.3 already requires every accepted submission to retain its answers), the description block above (bounded by `PROJECT_DESCRIPTION_MAX`, truncated with a pointer to the submission), and `customData.intake` on the record (`{ formKey, submissionId }`, provenance only). The existing lead comment (`addOwnerNote`) stays for leads; tasks use the description block so the agent that claims the task sees the answers without a second read.

The existing questions model is unchanged, with one exception: the `audio` question type attaches a recording to a lead (`persistIntakeRecording` takes a `leadId`), so a task or project form with an audio question fails validation at save time in the first slice.

### 4. Access and abuse controls

Scope of the created record. A public submission has no identity, so the record is a system write: `overrideAccess: true`, no request user, `assignedById` null (the tasks hook already stores null for a system write), no `createdBy`. Project, group and assignee come only from the saved config. The form's default is the pool.

Visibility by configuration:

| Config                            | Who can read the task                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| No assignee, no project, no group | Pool task: agent members, owners and managers. Human staff do not (`POOL_TASK`, `docs/guides/agents.md`).       |
| Assignee set                      | The assignee, owners and managers; not in the pool, because a responsible person exists without a lapsed lease. |
| Project set                       | Project members, owners and managers; not in the pool. An agent outside the project cannot see or claim it.     |
| Group set                         | Group members, owners and managers; not in the pool.                                                            |
| `ownerOnly`                       | Owners and managers only; never claimable.                                                                      |

How an unassigned task reaches the queue: with no assignee, project or group, the task sits in the default stage of the first task workflow. That stage's category must be `backlog` or `open` for `claimable` to accept it, so the adapter checks the category when it picks the stage and the form save refuses a queue destination when the tenant's default task stage is not claimable. The agent then finds it through `GET /api/v1/tasks/queue` (`docs/guides/agents.md`).

Spec §9.10, `POOL_TASK` and `docs/guides/agents.md` limit the pool to agent members, and this plan follows them. The owner confirms below whether human staff should ever see pool tasks; if so, that is a separate access change.

Controls, in order of the existing gates, unchanged for the lead path:

- Origin allowlist, Turnstile (forced in production for the web channel), the 16 KB bound and the per-IP rate limit apply to every destination unchanged.
- Daily cap per form: a new `dailyCap` (default 200 for task and project forms, none for lead forms to preserve behaviour). The store counts accepted submissions for the form since local midnight using the existing `form` and `receivedAt` index; at the cap the endpoint answers `RATE_LIMITED`. The first refusal in a day notifies the form's recipients once, using a dedupe key such as `intake_cap:<formId>:<date>`. The binding cannot express a daily window (`limit` 10, `period` 60), which is why this is a count and not a second binding.
- Project destination is the higher-risk write, so the first project slice accepts the server-key channel only (`serverKeyHashes`), never the anonymous web channel. Open question below.
- Email channel: `mail-intake.ts` submits with `channel: 'email'` and skips Turnstile. A task or project form with an `emailAlias` is refused at save time until the owner decides how sender trust should work for non-lead records.
- Authenticated sales override: `authenticatedSalesActor` and its `defaultOwnerId` and dedupe namespace apply to the lead destination only; a task form treats the session as anonymous.
- The created task never carries free-form HTML; description is plain text, as for leads.

Who is notified: the form's `notifyUserIds` and `notifyGroupIds` through the existing `notify` path, with the record type widened to `task` or `project` (the notification already carries `recordType` and `recordId`; confirming the platform record reference accepts them is a slice 1 gate). A configured assignee also gets an `assigned` notification with a dedupe key built from the task id. Agents are not pushed anything; they poll the queue, and the source documents no agent notification channel.

### 5. Idempotency and duplicate submissions

Today `intakeDedupeKey` hashes `formId`, the lower-cased email or digits of the phone, the local date and the canonical answers, minus `cf-turnstile-response`. The submission row is inserted first under a unique `dedupeKey`; if another request wins that insert, `recoverConcurrentSubmission` re-reads it and replays the idempotent lead and schedule writes (`ensureAcceptedLead`). The `recoverable` marker identifies rows written with that protocol.

Proposal:

1. Generalize `ensureAcceptedLead` to `ensureAcceptedRecords`, which replays the ordered destination list. Each destination is idempotent by its own unique key: leads by `intakeSubmissionId` (as now), tasks by `requestKey = intake:<submissionId>:task`, projects by `intakeSubmissionId`.
2. A crash between the companion lead and the task leaves a recoverable submission; the next retry finishes the missing record rather than creating a second lead (the lead is found by `findLeadBySubmission`).
3. Add an optional reserved answer `submissionKey` (a string of at most 128 characters), handled like `cf-turnstile-response`: removed from the stored answers. When present, `dedupeKey` is `sha256(formId + ':key:' + submissionKey)`; when absent, the current content key applies unchanged. The hosted form page generates one key per page load and keeps it across retries, so a double click or a flaky network collapses to one task, while two deliberate identical requests from two page loads stay separate. Server integrations can send their own key for exactly-once creation.
4. The content-key weakness remains for forms that send no key: two different people with the same contact and identical answers on one local day collapse, as they do for leads. For a task this can hide a real second request, so the hosted page always sends a key.
5. A `duplicate` response returns `status: 'duplicate'` and the form's success message, never the record id, as today (`resultResponse` in `request.ts`).
6. Contact matching (`findLeadByContact`) applies only to the companion lead. Tasks and projects are never merged into an existing record by contact.

### 6. Settings UI and management API

Settings, Intake (`apps/web/src/app/(app)/settings/intake/`):

- Progressive disclosure: the form editor opens as it does now. One new first control, "What should a submission create?", is a three-way choice (Lead, Task, Project) with Lead selected. It is the only new item shown by default.
- Choosing Task reveals only: who gets it (a person, or "Anyone on the agent queue"), priority default, and the questions mapping. Project, group, owner-only, daily cap and the companion lead checkbox go inside the existing "Advanced settings" `<details>`.
- One clear primary action: the existing save button stays the only primary button. The destination change shows a plain-language summary above it ("Each submission creates one task in the agent queue").
- Changing destination on a form that already has a field map does not discard anything: answers mapped to a target the new destination lacks are listed as "Choose where this goes" and block saving until chosen or ignored, using the same validation `parseFieldMap` runs today.
- The sales hosted-form launcher (`listActiveHostedIntakeForms`) keeps listing only lead forms, so a support or content form never appears in the sales picker.
- All copy goes in the existing `apps/web/src/i18n/` intake catalogues with `en` and `es` entries, per `AGENTS.md`.

Management API (companion work; it does not exist in this repository today). The destination fields are part of the same body schema, so the UI and the API share one validator: move `parseIntakeFormSettings` rules into `module-intake`, next to the new `destinationConfig` schema, and have the server action and the `/api/v1/intake-forms` route both call it. The route follows the registry pattern of `apps/web/src/server/api/contracts.ts`. Fields: `targetRecordType`, `alsoCreateLead`, `destinationConfig`. Reads never return `serverKeyHashes`. A task or project form created over the API passes the same save-time checks (active assignee, claimable default stage, no audio question, no email alias).

### 7. Tests and verification

Per `AGENTS.md`, behaviour is checked against the running app first; tests are added only for what a response cannot reveal.

Tests (written through an in-memory `IntakeStore` double modelled on `packages/modules/crm/test/memory-crm.ts`, each made to fail first):

- Module: `mappedTask` and `mappedProject` unit cases in `packages/modules/intake/test/`; a lead-only form produces byte-identical output to today; an unknown destination is rejected.
- Replay and race: two concurrent identical submissions create one task; a crash after the companion lead and before the task is finished by the retry with one lead and one task; `submissionKey` retries collapse and distinct keys do not. Prove uniqueness on the real local database with the workers pool, as `AGENTS.md` requires, since a fake accepts what the real unique index rejects.
- Access leaks: after an anonymous submission, the generic Payload API and `/api/v1/tasks` deny it to unauthenticated callers; a pool task is readable by an agent member and not by staff; an assignee task is readable by the assignee only; an inactive assignee configured on a form fails closed.
- Hook behaviour: a system task create with no user stores `assignedById` null and the persisted participants match the config.
- Cap: the daily cap refuses the next submission and notifies once.

Running-app gates (command, expected, observed, recorded in the commit body as `Verified:`):

1. `POST /api/v1/intake/<task form>` with a valid origin returns 200 `accepted`; `GET /api/v1/tasks/queue` as an agent token lists the task with the expected priority and due date.
2. The same POST again returns `duplicate`; the queue count is unchanged.
3. A lead form created before the change still creates a lead with the same fields, source and notifications.
4. Staff sign-in does not list the pool task; the owner sees it.
5. Settings, Intake at desktop and 390 pixel width: create a task form, save, load the hosted page, submit, and check the console for errors. An HTTP 200 alone is not accepted.

Static gates: `pnpm verify`, including `pnpm depcruise` to prove no module imports another.

### 8. Risks, open questions and delivery order

Risks:

- Spam fills the agent queue. Turnstile, the per-IP limit and the daily cap bound it; a cap that is too low drops real requests, so the cap refusal notifies a manager.
- Wrong work reaches an agent, since a pool task carries untrusted public text and an agent acts on it. The description labels the content as submitted by an outside person, and the guide in `docs/guides/agents.md` should say so. Prompt injection through a public form is real; the agent safety model needs to treat pool task text as untrusted input.
- Rolling back code while a non-lead form is active turns it into a lead form (section 2).
- The spec's staff-pool wording disagrees with the code and needs the owner's answer.
- Dropping the email or phone requirement for anonymous support forms is deliberately not proposed; it would leave a task nobody can answer.

Open questions for the owner:

1. Should human staff ever see pool tasks, or stay agent only as the code and agent guide say?
2. May a public web form create a project, or only a server-key integration? Recommended: server key only.
3. Is a daily cap of 200 acceptable, and who is notified at the cap?
4. Should a task form require an email or phone, as every form does now? Recommended: yes in the first slice.
5. Must the companion lead merge into an existing lead by contact, as lead forms do today, or always create a new lead? Recommended: merge, for consistency.
6. Should the submitter be allowed to pick a routing label (a select the manager maps to a project or person) in a later slice?

Delivery order:

1. **Slice 1, task destination.** Destination select and `destinationConfig` for tasks, `mappedTask`, `createTask` on the store, hosted and server-key channels, assignee or pool queue, the unique-key replay, the daily cap, the save-time checks, and the settings control. Excludes the companion lead, projects, the email channel, routing questions and the management API. This is the smallest slice because it adds one record type to one unchanged pipeline and reuses the existing task request key, pool rule and queue.
2. **Slice 2, companion lead and submission key.** `alsoCreateLead`, `companionRecordId`, `submissionKey` on the hosted page, and the generalized recovery replay.
3. **Slice 3, management API.** Share the validator through `module-intake`, then add `/api/v1/intake-forms` with the destination fields once the companion work lands.
4. **Slice 4, project destination.** Server-key channel only, the `projects.intake_submission_id` migration and `mappedProject`.
5. **Slice 5, routing questions and the email channel,** only if the owner asks for them.

Each slice updates spec §10.3, the intake module README invariants and `docs/guides/agents.md` in the same change.
