# Contributing

Thanks for helping. This guide covers the setup, the checks every change must pass and how to propose a change.

## Setup

Node.js 22 and pnpm 10 (the pinned version is selected automatically). Then:

```sh
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
pnpm db:reset:local   # a local D1 database from the migrations
pnpm seed:dev         # base data: a demo workspace with fictional people
pnpm dev              # http://localhost:3000
```

The seed password in `scripts/seed/data.ts` is for local databases only; never reuse it.

## Before you open a pull request

```sh
pnpm verify           # format, types, lint, architecture rules, dead code, docs checks, tests, build, size
```

`pnpm verify:fast` runs the quick subset while you work. A change that adds behaviour needs a test beside it, and a new API endpoint needs its entry in the contract registry (`AGENTS.md` explains where code lives and shows golden examples).

## Conventions

- Conventional Commits: `feat(crm): …`, `fix(web): …`. List what a behaviour change was verified with under `Verified:`.
- Layers stay separate: `kernel`, `platform`, `modules`, `adapters`, `ui`. The architecture checks fail on a wrong import.
- Documentation describes current behaviour only. Link to the owning document instead of repeating it. Decisions go in `docs/adr/`, findings in `docs/backlog/`.
- Keep customer names, domains and data out of the repository. Tenant configuration lives outside it (see `tenants/README.md`); fixtures and seeds use fictional names and `.example.test` addresses.

## Reporting problems

Bugs and ideas: open an issue with steps to reproduce. Security issues: see [SECURITY.md](SECURITY.md); do not file them publicly.

## Licence

By contributing you agree that your contribution is licensed under the MIT licence in [LICENSE](LICENSE).
