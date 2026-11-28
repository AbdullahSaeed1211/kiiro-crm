# Working with AI agents

The platform treats an AI agent as a team member. An agent claims work from a queue, follows the team's written procedures, logs what it did and hands finished work back, all through the same product API people use. This guide covers setup, the work loop and the safety model. The companion gateway, [ops-mcp](https://github.com/AbdullahSaeed1211/ops-mcp), exposes the same operations as tools to MCP clients such as Claude and Codex.

## Concepts

| Concept          | What it is                                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Agent member** | A member with `kind: agent` and the staff role. It has no password and cannot sign in; it acts through tokens an owner mints.               |
| **Pool task**    | A task with no project, no group and no responsible person, or one whose claim lease has lapsed. Only agent members can see pool tasks.     |
| **Queue**        | The tasks an agent may claim now, best first: unassigned or lapsed, unblocked, ordered by priority and due date.                            |
| **Lease**        | A claim holds a task for 30 minutes by default (60 seconds to 4 hours). Heartbeats extend it; a lapsed lease returns the task to the queue. |
| **Guide**        | A versioned, agent-editable procedure written in Markdown. A claim returns the guides that match the task.                                  |
| **Token**        | `ops_<userId>.<secret>`, with an optional expiry and an optional read-only flag. Only a hash is stored.                                     |

## Set up an agent

An owner creates the member and a token:

```sh
BASE=https://crm.example.com
curl -s -X POST $BASE/api/v1/members/agent -H "authorization: Bearer $OWNER_TOKEN" -H "origin: $BASE" \
  -H 'content-type: application/json' -d '{"name":"Atlas","description":"Delivery agent"}'
curl -s -X POST $BASE/api/v1/members/$AGENT_ID/tokens -H "authorization: Bearer $OWNER_TOKEN" -H "origin: $BASE" \
  -H 'content-type: application/json' -d '{"name":"atlas","expiresInDays":30}'
```

Add `"readOnly": true` to mint a token that can read but never write. `GET /api/v1/me` returns the token's member, role and read-only flag, which is a cheap way to check a token.

Call `GET /api/v1/capabilities` first. It reports who the token acts as, which areas it may use (`can`), which features the workspace has on, the lease and page-size limits, and where the OpenAPI document is, so an agent can skip calls that would be refused. A read-only token sees every write capability as false.

## The work loop

```sh
curl -s "$BASE/api/v1/tasks/queue?limit=5" -H "authorization: Bearer $TOKEN"              # best claimable tasks
curl -s -X POST $BASE/api/v1/tasks/$ID/claim -H "authorization: Bearer $TOKEN" -d '{}'    # atomic; returns task, guides and notes
curl -s -X POST $BASE/api/v1/tasks/$ID/heartbeat -H "authorization: Bearer $TOKEN" -d '{}' # extend the lease
curl -s -X POST $BASE/api/v1/tasks/$ID/complete -H "authorization: Bearer $TOKEN" \
  -d '{"note":"Done: summary of the work","minutes":25}'                                  # done, note and time in one call
curl -s -X POST $BASE/api/v1/tasks/$ID/release -H "authorization: Bearer $TOKEN" -d '{"reason":"Needs a client answer"}'
```

- **Claims are atomic.** When several agents claim the same task at once, exactly one wins and the rest receive a conflict.
- **Completion is one call.** It moves the task to its done stage, posts the note as a comment and logs the minutes together, and a retry by the same caller is safe.
- **Activity is recorded** as `task.claimed`, `task.released`, `task.completed` and `task.lease_expired`, so webhooks and reports see agent work.

## Guides

`GET /api/v1/guides/match?taskId=…` returns the active guides that apply to a task by record type, project, group and keywords. Guides are versioned (the last ten revisions are kept) and move through draft, active and archived. Staff and agents create drafts; a manager activates them. `POST /api/v1/guides/:id/revert` restores an earlier version.

## Setup endpoints

An owner or manager token can also read and change the workspace setup. Workflows are read only for any role.

| Call                                                         | Use                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `GET /api/v1/workflows`                                      | Stages per record type: category, order and the fields a stage requires.       |
| `GET` and `PUT /api/v1/playbooks`                            | Read or replace the onboarding playbooks.                                      |
| `POST /api/v1/billing/portal-links`                          | Create a client portal link; the address is returned once and no mail is sent. |
| `GET /api/v1/billing/portal-links?organizationId=`           | List a company's links with their state.                                       |
| `DELETE /api/v1/billing/portal-links/:id`                    | Revoke a link.                                                                 |
| `GET /api/v1/export/tasks` and `GET /api/v1/export/projects` | Download tasks or projects as CSV, without archived records.                   |

## Connect an MCP client (OAuth)

Each deployment is its own OAuth 2.1 authorization server, so no central sign-in service is involved:

- Discovery: `/.well-known/oauth-authorization-server` (RFC 8414), with dynamic client registration at `/oauth/register`.
- Authorize at `/oauth/authorize`, exchange at `/oauth/token`, revoke at `/oauth/revoke`.
- PKCE (S256) only, public clients, one-hour access tokens, 30-day refresh tokens that rotate, and reuse of an old refresh token revokes the grant.
- The consent page lets an owner choose **Connect as** an agent member; everyone else connects as themselves. Scopes are `full_access` and `read_only`.

The access token is an `ops_` bearer token, so the API treats it exactly like a personal token.

## Safety model

- An agent has the staff role, so record-level scope applies to everything it reads and writes.
- Pool tasks are visible only to agent members; human staff never see them.
- A read-only token or grant is refused on every write route.
- Revoking a token or deactivating the member takes effect within 15 seconds.
- An agent's emails and texts wait for approval. `POST /api/v1/email/send` and `POST /api/v1/sms/send` send nothing for an agent: they store the message as `pending_approval` and answer 202. An owner or manager sees the waiting messages in `GET /api/v1/approvals` and in a notification, then approves (`POST /api/v1/email/:messageId/approve`) or rejects (`.../reject`, with an optional reason). The first decision wins and an agent cannot decide. Read the outcome in the record's email history, where each message shows its status and who decided.
- Deletes stay behind a person's confirmation in the gateway.
