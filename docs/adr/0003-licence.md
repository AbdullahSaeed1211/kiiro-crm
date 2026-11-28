# ADR-0003: Licence

**Status:** accepted

## Context

The repository is public. Until now the package metadata said `UNLICENSED`, which grants no rights and blocks reuse, forks and contributions. The platform is white-label by design: each deployment is configured from a tenant file kept outside this repository, so the code itself holds no customer data or branding.

## Decision

The code is released under the **MIT licence** (see `LICENSE`). Copyright is held by the author.

## Consequences

- Anyone may use, modify, host and sell the software, including as a competing hosted service, provided the licence notice is kept.
- The licence covers the code only. Hosting, support, service levels and data handling for a customer are agreed separately.
- Third-party code keeps its own licence under `third_party/`. Only MIT and Apache-2.0 sources are vendored; anything under a stricter licence stays behaviour reference only and is re-implemented.
- Contributions are accepted under the same licence.
