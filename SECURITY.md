# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub's "Report a vulnerability" button on the Security tab of this repository. Include what you found, how to reproduce it and the impact you expect. Do not open a public issue.

You can expect an acknowledgement within a few days. Fixes ship in a tagged release; the notes say what changed.

## Scope

In scope: the application in this repository, including authentication, sessions, API tokens, the OAuth authorization server, tenant isolation, file access and the product API.

Out of scope: third-party services the platform integrates with, and a deployment's own configuration.

## How the platform protects tenants

- One Worker, database and file bucket per tenant: a bug in one tenant's data path cannot reach another's storage.
- Personal API tokens and OAuth access tokens act as their user with that user's role and scope. Token secrets are stored hashed. A read-only token is refused on every write route.
- Bearer-token authentication is cached for up to 15 seconds per Worker instance, so a revoked token or a deactivated user stops working within 15 seconds. Sessions and failed authentication are never cached.
- OAuth uses PKCE (S256) only, public clients, one-hour access tokens and rotating refresh tokens with reuse detection.
- Secrets live in Worker secrets and local `.dev.vars` files, never in the repository.

## Supported versions

Security fixes go to the latest tagged release.
