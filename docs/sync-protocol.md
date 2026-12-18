# Cloud sync protocol

## Current state
The clients persist a durable local outbox. No Supabase transport, RPC, migration, or production schema change has been applied. The original Supabase project ref is not visible to the connected Supabase account, so schema and protocol work is repository-only.

## Event identity and acknowledgement
- Every outbox event has a unique immutable event ID, independent of the trade ID.
- A new local edit replaces unsent events for that entity but receives a fresh event ID. Acknowledging an older in-flight event cannot delete a newer edit.
- The client removes an event only when the server acknowledges that exact event ID.
- Network errors, malformed responses, and version conflicts leave affected local events queued.
- Server receipts are idempotent by event ID; replay returns the original result.

## Versioning and conflicts
- Each server trade has a monotonically increasing version.
- Upserts carry the server version last observed by the device.
- A version mismatch returns a conflict and does not overwrite the server row.
- Deletion uses a soft-delete tombstone (deleted_at), never a physical delete.
- Conflict resolution must preserve both versions and require an explicit resolution; no silent last-write-wins.

## Workspace authorization
- Every account and trade belongs to a workspace.
- RLS enforces membership and role checks on the server.
- viewer is read-only; editor creates and updates journal records; admin manages members; owner controls the workspace.
- Authorization never uses user-editable user_metadata.
- The client uses a publishable key and the signed-in user's session only. Service-role keys never ship to clients.

## Decimal and audit rules
- Client/API monetary values are decimal strings; PostgreSQL stores NUMERIC.
- Do not calculate P&L or FX conversion with JavaScript floating point.
- Preserve original trade timestamps and import provenance. Server updated_at and version are server-controlled.
- Immutable execution/fill records require adjustment records for corrections.

## Release gates
1. Restore access to the intended Supabase project; do not substitute the unrelated ecom or overview projects.
2. Review the SQL draft against the recovered project's actual schema and migrations.
3. Generate a real migration with the Supabase CLI only after the intended project is known and local tooling is available.
4. Test RLS with two users and two workspaces, including cross-tenant reads/writes and role escalation.
5. Implement idempotent server-side batch apply and conflict responses; verify replay and concurrent edits.
6. Only then wire the transport into the app and enable sync.
