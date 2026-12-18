# Core data model

## Tenant boundary

A workspace is the tenant boundary. Every tenant-owned row carries `workspace_id` directly or through a parent relationship whose ownership is checked in the same policy. Membership roles are stored in a dedicated membership table; user-editable profile metadata is never used for authorization.

Initial roles: owner, admin, trader, analyst, viewer. A personal workspace is private by default.

## Entities

- **workspaces** — tenant root, owner, name, created timestamp.
- **workspace_members** — workspace/user/role membership, invitation state, audit timestamps.
- **trading_accounts** — workspace-owned account name, base currency, reporting timezone, broker label (not credentials).
- **instruments** — canonical symbol, asset class, quote currency, calculation adapter, versioned verified contract specification.
- **trades** — journal-level position grouping, account/instrument references, long/short, lifecycle timestamps, optional strategy and notes.
- **executions** — immutable fills/partials, open/close action, quantity, price, fee amount/currency, conversion provenance, external execution ID and source hash.
- **strategies**, **tags**, **trade_tags** — reusable classification metadata.
- **journal_attachments** — private Storage object references; no public bucket.
- **import_batches**, **import_rows** — file hash, source provenance, row-level validation result, idempotency key.
- **sync_operations** — client-generated operation UUID, device ID, payload version, server acknowledgement and conflict state.
- **risk_profiles** — account-scoped limits and reporting preferences; they warn/block journaling workflows only, never submit orders.
- **audit_events** — append-only security and data-change history.

## Ledger invariants

1. Executions are immutable after acceptance. Corrections use explicit reversal/adjustment records and preserve the original event.
2. Partial fills and partial exits remain separate executions. The trade is an aggregate, not the source of truth for fill prices.
3. Monetary and quantity values are PostgreSQL NUMERIC, transported through APIs as decimal strings.
4. Fees retain their original currency and a timestamped conversion rate/provenance into the account currency.
5. Timestamps are UTC; the account IANA timezone defines daily/weekly/monthly report boundaries.
6. External IDs and content hashes enforce idempotent imports without discarding the raw source row.
7. A trade cannot reference an account or instrument outside its workspace.
8. Tenant isolation is enforced by RLS on every exposed tenant table, including membership-aware policies. UPDATE policies need both USING and WITH CHECK predicates.
9. Views exposed through the Data API must use security_invoker where supported or remain inaccessible to untrusted roles.
10. No browser/mobile client receives service-role or secret API keys.

## Offline sync

Each local mutation receives a UUID operation ID before it enters the durable outbox. Retries reuse that ID. The server records processed IDs and returns the original result for duplicate delivery. Conflicts are explicit; immutable execution events are not silently overwritten. User-editable notes can use a documented last-write-wins or revision-based policy.

## Migration gate

This is a logical model, not an applied schema. Before producing or applying migrations, recover the original Supabase project and compare existing tables, constraints, triggers, RLS policies, storage buckets, and data. Migrations must be additive where possible and include rollback/recovery instructions.
