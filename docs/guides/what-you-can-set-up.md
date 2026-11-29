# What you can set up

A team can have a website form feeding a pipeline, a won deal that starts its own onboarding project, quotes that become invoices with a client portal link, and AI agents working a task queue, all from Settings and without code. This guide lists what exists, in the order it pays off, with what each needs and where it stops. It uses the fictional agency Acme and `.example.test` addresses.

Each item names its owner document. Settings screens are for owners and managers unless stated; the [owner guide](owner-guide.md) has the step-by-step and the [staff quick start](staff-quickstart.md) covers daily use.

## Pick your first three

1. **A lead form and a first-response target.** Leads start arriving and nothing waits unnoticed.
2. **Pipeline stages and a won-deal playbook.** The path from lead to started work is then yours, not a default.
3. **Attendance and Today.** The team has one place to start each day, which builds the habit that keeps the other data current.

Then add quotes and invoices, the newsletter, recurring work and automation rules as the team needs them. Import comes first if you have an existing spreadsheet of clients, because every later step is easier with real records in place.

## Bring leads in

**You get:** a public form endpoint or a hosted form that creates leads, with the answers mapped to lead fields and custom fields, and a lead owner picked in turn.

**Set up:** Settings, Intake. Add an intake form for Acme's site, list `https://www.acme.example.test` under "Allowed browser origins", and set the default owner, source and who is notified. For a hosted form, add questions under "Form questions"; the form then has a page at `/forms/<key>` and an iframe embed snippet. Under Settings, Sales, set the first-response target in hours (leads past it show an overdue marker) and the assignment rule that hands new leads to people in turn, per source. Details: [owner guide](owner-guide.md#bring-leads-in).

**Needs:** Turnstile protects browser submissions, and a hosted form needs the workspace's Turnstile site key (without it `/forms/<key>` returns 404). A server-to-server form uses a server key, shown once when generated.

**Limits:** lead creation is the only destination; a form cannot create projects or tasks ([spec](../spec.md#103-intake-opsmoduleintake) owns the contract). Pause a form with "Accept submissions" rather than deleting it.

## Shape the pipeline

**You get:** your own stage names and order for leads, deals, projects and tasks, with required fields before a stage, a list of lead sources and a list of lost reasons.

**Set up:** Settings, Workflows for stages. Each stage has a category (open, active, waiting, done, lost) that drives totals and reports. Settings, Fields adds custom fields on organizations, contacts, leads and deals, for example "Budget range"; a field can be required before a record enters a stage, and the move message names the missing field. Settings, Lists holds sources and lost reasons; a lost reason is required when marking something lost.

**Limits:** custom fields cover organizations, contacts, leads and deals only. Custom record types are not built ([product readiness](../product-readiness.md)).

## Start work when a deal is won

**You get:** every won deal starts a project named after the deal, with its tasks and due dates, linked back to the lead it came from.

**Set up:** Settings, Playbooks. Create a playbook such as "Acme onboarding" with its tasks and due days (counted from the day the deal is won), and mark it to run when a deal is won. Won and lost stages are set from the record page, because they ask for a lost reason or start onboarding.

**Limits:** bulk stage change cannot set won or lost stages ([owner guide](owner-guide.md#change-many-deals-or-leads-at-once)).

## Recurring work

**You get:** a task that creates its next copy when completed, and, per project, a monthly work-order cycle.

**Set up:**

- Repeating task: set **Repeats** on a task with a due date (every day, week, 2 weeks, month, 3 months or year). The Repeating view in Tasks lists each active schedule and its next run ([staff quick start](staff-quickstart.md#tasks)).
- Monthly work: on a project, **Monthly design work**, choose Set up, then the designers, the day work orders arrive and the day designs are due (1 to 31, clamped to short months; delivery falls in the following month). It is opt-in per project, applies to future cycles only, and pausing leaves existing tasks alone. Owners and managers can edit it through `PATCH /api/v1/projects/:id/monthly-design` ([spec](../spec.md#102-work-opsmodule-work)).

**Limits:** the monthly pattern is a design work-order cycle with its own wording, not a general scheduler. Publishing to an outside scheduler stays a separate step.

## A page per client

**You get:** one client page with contacts, leads, deals, projects, tasks, files, email, notes and, for owners and managers, quotes, invoices and what the client owes.

**Set up:** nothing; it exists for every organization at `/organizations/<id>`. Make tasks for a client from the New task button on the page. Per-client defaults such as payment terms are added as custom fields. Details: [client hub](../design/client-hub.md).

## Quotes, invoices and the client portal

**You get:** quotes with line items and tax that become invoices, numbered QUO-0001 and INV-0001, printable as PDF through the browser, and a private link for a client contact to see its quotes, invoices and project progress, with Accept and Decline on quotes.

**Set up:** Billing, choose the company, add items and save a draft. A sent document is fixed; an accepted quote becomes a draft invoice with the same items. Share the portal on the client's Billing tab: pick a contact, then copy or email the link, and revoke it there ([owner guide](owner-guide.md#see-who-changed-what)).

**Limits:** no online payment is taken. The link needs no password; the portal shows documents and project progress only, and every step is written to the Security tab.

## Client approval

**You get:** a private link by email that lets a client look at a deliverable or a month of social posts and approve it or ask for changes, with no login. The link opens an approvals-only page: no quotes, invoices or projects. The client sees the description, an Open button for the preview link and the attached image or file, and can comment on each item. The answer is recorded with the contact's name and the version they read, shown in the project's activity, and the owners are notified.

**Set up:** create the deliverable or the content items on the project, then call `POST /api/v1/deliverables/:id/send-for-approval` or `POST /api/v1/projects/:id/content-approvals` (anyone who can edit the project may send, including agents; an agent's email waits for an owner or manager to approve it first). Add `dryRun: true` to preview the email. Give a deliverable a `description` when you create it, and upload the image or PDF to the project first (`POST /api/v1/files`) and pass its id as `attachmentId`. Staff comment on an item with `POST /api/v1/deliverables/:id/comments` or `POST /api/v1/content/:id/comments`, and in the Comments button on the deliverable and on a content post. The client needs a contact with an email on the project's company, and email sending must be on for the tenant. Posts waiting on a client show in the Approval tab of the content calendar.

**Limits:** there is no screen to send yet, only the API. A link allows six answers a minute. Posts show as text with the channel and date; there is no platform preview, and content items have no attachment. A comment from staff sends no email, so the client sees it only when they open their link again. A comment is plain text up to 2,000 characters. Each send makes a new link; older links work until they expire or are revoked. A post that was sent can be scheduled only after the client approves it.

## Send a newsletter

**You get:** a send to subscribed contacts, optionally narrowed by named audiences, with a signed one-click unsubscribe link in every message and the send recorded on each contact's Email tab.

**Set up:** Settings, Newsletter. Tick "Newsletter subscriber" on contacts, or map a lead form question to "Newsletter opt-in". Name audiences, tick them on contacts, use "Send test", then send ([owner guide](owner-guide.md#send-the-newsletter)).

**Limits:** the first 150 go at once and the rest follow in rounds of 150 every 15 minutes. There is no scheduling, pause or retry.

## Attendance and Today

**You get:** a Today screen per person that leads with attendance, then planned tasks, and a self check-in and check-out page with personal history and a team view for owners and managers.

**Set up:** nothing. Staff use `/attendance` and Today. Rules and timestamps are in [spec section 10.2](../spec.md#102-work-opsmodule-work).

**Limits:** automatic late, absent and missed-checkout rules are not defined; shift hours are not configured ([README](../../README.md#agency-pilot-priorities)).

## Custom views, CSV in and out

**You get:** saved list views, a CSV import with a dry run, and CSV export.

**Set up:**

- Saved views: staff save a filter combination from a list ([staff quick start](staff-quickstart.md#work-a-lead)); owners and managers manage shared views under Settings, Views.
- Import: Settings, Import takes organizations, contacts, leads and deals, up to 5 MB and 500 rows per file. **Check file** saves nothing and lists problems by row ([owner guide](owner-guide.md#import-from-a-spreadsheet)).
- Export: records are exported through `GET /api/v1/export/<recordType>`, and the activity log and time report have Export CSV and Download CSV buttons. The README lists export of organizations, contacts, leads and deals.

**Limits:** projects and tasks are not imported.

## Email on records

**You get:** per-record email threads, saved templates staff insert in the email box (`{{firstName}}`, `{{name}}`), and inbound replies routed to the right record.

**Set up:** templates under Settings, Sales; sender details under Settings, Email (owners). Inbound routing is an operator step: Cloudflare Email Routing and the mail router are set up when the tenant is provisioned ([onboarding runbook](../runbooks/onboarding-customer.md), [spec](../spec.md#104-mail-opsmodulemail)).

**Limits:** an inbound message is accepted only when the sender matches an email on the record or an active user; otherwise it is quarantined. Text messages need a Twilio connection by the operator, and the workspace has no Text button until then ([owner guide](owner-guide.md#text-messages)).

## Automation and webhooks

**You get:** "when X, do Y" rules, and signed events sent to other systems.

**Set up:**

- Rules: Settings, Automation. A rule has one trigger (lead created, lead with no reply for N days, deal stage changed, deal won, deal lost, task overdue), up to five conditions (source, owner, stage, value) and up to five actions: create a task, assign an owner, or notify a person. Up to 20 rules; a run history is shown on the same page.
- Webhooks: Settings, Webhooks (owners). Add an `https://` address, choose events and press **Send test**. Zapier, Make and n8n can receive them ([owner guide](owner-guide.md#connect-other-systems)).

**Limits:** rules are evaluated by the scheduled job only, and an action never starts another rule in the same pass ([history](../history.md)). A failed webhook is retried twice and then not queued again.

## Roles, groups and invitations

**You get:** owner, manager and staff roles with record-level scope, groups such as Design, invitations by email, and an audit trail.

**Set up:** Settings, Members to invite and set roles; Settings, Groups for teams. Anyone can turn on two-step sign-in under Settings, Profile. The role table is in the [owner guide](owner-guide.md#roles).

**Limits:** invitations expire after 7 days by default (decision D-37 in the [spec](../spec.md)).

## AI agents

**You get:** agent members that claim tasks from a queue with a lease, follow your written procedures, and finish with a note and logged time in one call, plus OAuth sign-in for MCP clients.

**Set up:** an owner creates the agent member and a token through the API, then connects a client. The steps, safety model and OAuth details are in [AI agents](agents.md); the companion gateway is [ops-mcp](https://github.com/AbdullahSaeed1211/ops-mcp).

**Limits:** see [AI agents](agents.md#safety-model).

## Calling

**You get:** a browser dialer, assigned numbers, call history and private recordings.

**Needs:** the platform operator must enable a provider for the tenant; calling is disabled by default and a deployment without provider setup reports it as unavailable. Live carrier calls are unverified ([US calling](../plans/us-calling.md)).
