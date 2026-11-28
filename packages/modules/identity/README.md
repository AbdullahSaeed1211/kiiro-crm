# @ops/module-identity

## Purpose

Membership: invitations, member access (role, active flag, groups, manager) and groups.

## Public API

The module exports the commands `inviteMember`, `resendInvitation`, `revokeInvitation`, `saveMember`, `saveGroup` and `deleteGroup`, the agent commands `createAgent`, `mintMemberToken`, `listMemberTokens` and `revokeMemberToken`, their zod schemas, and the `IdentityRepository`, `IdentityDeps` and `MemberTokenStore` ports. Server actions in `apps/web/src/server/actions/settings/members.ts` and the `/api/v1/invitations`, `/api/v1/members` and `/api/v1/groups` routes call them.

## Ports

- `IdentityRepository`: member and invitation lookups, invitation creation and revocation, member access updates and group writes. Writes the store rejects come back as failures.
- `IdentityDeps.newToken`: returns a random invitation token and its SHA-256 hash; only the hash is stored.

## Invariants

- Only owners and managers act; `can(actor, 'manage_members', { role })` decides which roles each may invite, manage and assign, so a manager cannot make an owner.
- An email that belongs to a member, or has a pending invitation, cannot be invited again.
- Resending issues a new link and revokes the old one; accepted invitations cannot be resent.
- Agents (`kind: 'agent'`) are staff-role members made by an owner; they sign in only with API tokens and keep the staff role. Only an owner manages tokens through these commands, and only for agents or themself.
- A member cannot deactivate their own account. The Payload `protectLastActiveOwner` hook keeps the last active owner, and its 409 comes back as `CONFLICT`.
