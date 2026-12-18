# SamFXBook 2.0

A multi-user trading journal and performance analytics platform for manual traders. SamFXBook is an independent product; it is not Myfxbook.

## Product principles

- Journal and analytics first; simple, fast workflows across web and Android.
- Support multiple markets and asset classes through explicit calculation adapters.
- Multi-user workspaces with private-by-default personal data and role-based access.
- Hybrid online/offline operation with durable local queues and conflict-aware synchronization.
- Optional AI assistance, always opt-in; AI is not required for core workflows.
- No trade execution, custody, withdrawal, or broker credential storage.

## Initial architecture

- Web: Next.js + TypeScript.
- Android: Kotlin + Jetpack Compose.
- Backend: Supabase Auth, PostgreSQL, private Storage, and Edge Functions.
- Local data: IndexedDB for web and Room for Android.
- Domain packages: shared financial calculations, validation, analytics contracts, and API schemas.

The backend is the synchronization authority. Offline clients write to durable outboxes, use idempotency keys, and reconcile server changes. Local storage must remain usable while offline. Backups are encrypted recovery artifacts, not a second active-active database.

## Core product areas

1. Overview and account performance.
2. Trade journal, quick-add, trade details, partial fills, and partial exits.
3. CSV import center with preview, validation, duplicate detection, and idempotent import.
4. Accounts, instruments, strategies, tags, and attachments.
5. Analytics, risk limits, daily/weekly/monthly reviews, and exports.
6. Workspace members and roles.
7. Optional read-only integrations and Telegram notifications.
8. Optional AI coach, disabled by default.

## Financial data rules

- Store prices, quantities, fees, and monetary values with PostgreSQL NUMERIC, never floating-point database columns.
- Store timestamps in UTC and retain the account's IANA timezone for reporting boundaries.
- Preserve raw imported records and provenance.
- Model executions/fills as immutable facts; corrections are explicit adjustments with audit history.
- Calculate realized/unrealized P&L through asset-specific adapters; account for fees, funding, commissions, currency conversion, and contract specifications where applicable.
- Never silently assume that all markets share the same lot, tick, multiplier, or P&L rules.

## Security baseline

- Enforce tenant isolation with PostgreSQL Row Level Security on every tenant-owned table.
- Keep service-role secrets server-side only; never ship them to web or Android clients.
- Use private object storage and short-lived signed URLs for attachments.
- Apply least-privilege workspace roles and audit security-sensitive actions.
- Broker connections, if added, must be read-only and explicitly consented to.
- AI receives only user-approved journal context and never credentials or signing material.

## Delivery sequence

- P0 — Recovery and foundation: verify available source, database, integrations, product decisions, and recovery material; establish schemas, contracts, and development environment.
- P1 — Financial core: authentication, workspaces, accounts, instruments, executions, journal, and deterministic calculations.
- P2 — Offline and insight: local persistence, outbox sync, conflict handling, imports, analytics, reviews, and exports.
- P3 — Integrations and collaboration: role management, Telegram notifications, and carefully scoped read-only integrations.
- P4 — Optional advanced tools: AI coach, replay, and backtesting only after core correctness and opt-in controls.

## Required verification before release

- Financial calculation fixtures for supported asset classes, partial fills/exits, fees, and multi-currency accounts.
- CSV import idempotency and malformed-input tests.
- Cross-tenant access and role-permission tests.
- Offline restart, retry, duplicate delivery, and conflict-resolution tests.
- Backup/restore drills and responsive/accessibility checks.

## Current status

The repository was empty at initial inspection and is now the working home for SamFXBook 2.0. The `feat/samfxbook-foundation` branch contains the initial TypeScript domain package, decimal-based linear P&L adapter, ledger contracts, financial-model and data-model documentation, recovery inventory, and CI workflow. A draft pull request is open for review. The application UI, full asset-class adapters, database migrations, RLS policies, offline clients, integrations, and deployment are not yet implemented. CI has not reported a run, and tests have not yet been executed in this environment.

## Working rules

- Inspect before changing existing data or production services.
- Keep credentials and personal financial data out of source control.
- Do not deploy, alter production databases, or connect live broker accounts without explicit approval.
- Prefer small, verifiable implementation slices over repeated audit cycles.
