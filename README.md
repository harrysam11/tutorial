# SamFXBook 2.0

A multi-user trading journal and performance analytics platform for manual traders. SamFXBook is an independent product; it is not Myfxbook.

## Product principles

- Journal and analytics first; simple workflows across web and Android.
- Support multiple markets through explicit calculation adapters.
- Multi-user workspaces with private-by-default data and role-based access.
- Offline-first operation: local writes, durable outbox, and conflict-aware cloud sync.
- Optional AI assistance; AI is not required for core workflows.
- No trade execution, custody, withdrawals, or broker credential storage.

## Technology

- **Client:** React Native + Expo + TypeScript, shared across Android and web.
- **Financial engine:** Rust with rust_decimal; one canonical calculation implementation.
- **Backend:** Supabase Auth, PostgreSQL, private Storage, and Edge Functions (planned).
- **Offline Android:** SQLite through expo-sqlite.
- **Offline web:** IndexedDB plus a service-worker app shell cache.
- **Tests:** Vitest, Rust unit tests, cross-platform storage tests, and Playwright.

See [docs/architecture.md](docs/architecture.md) and [docs/offline-first.md](docs/offline-first.md).

## Financial data rules

- Store prices, quantities, fees, and monetary values as decimal strings at API boundaries and PostgreSQL NUMERIC in storage.
- Store timestamps in UTC and retain account IANA timezone for reporting boundaries.
- Preserve raw imported records and provenance.
- Model executions/fills as immutable facts; corrections are explicit adjustments with audit history.
- Use asset-specific adapters with verified contract specifications and conversion provenance.
- Never silently assume all markets share the same lot, tick, multiplier, or P&L rules.

## Security baseline

- Enforce tenant isolation with PostgreSQL Row Level Security on every tenant-owned table.
- Keep service-role secrets server-side only; never ship them to clients.
- Use private object storage and short-lived signed URLs for attachments.
- Apply least-privilege workspace roles and audit security-sensitive actions.
- Broker connections, if added, must be read-only and explicitly consented to.
- AI receives only user-approved journal context and never credentials or signing material.

## Delivery

- **P0 — Recovery and foundation:** verify source, database, integrations, and product decisions.
- **P1 — Financial core:** workspaces, accounts, instruments, executions, journal, and deterministic calculations.
- **P2 — Offline and insight:** durable local storage, sync outbox, conflict handling, imports, analytics, reviews, and exports.
- **P3 — Integrations:** role management, notifications, and read-only integrations.
- **P4 — Optional advanced tools:** AI coach, replay, and backtesting after core correctness.

## Current implementation status

- [x] TypeScript domain foundation and decimal linear-P&L tests.
- [x] Expo + React Native Android/web client prototype.
- [x] Rust decimal finance-core crate and linear-adapter tests.
- [x] Android local SQLite persistence and transactional sync outbox.
- [x] Web IndexedDB persistence and transactional sync outbox.
- [x] Web service-worker app-shell and static-asset cache.
- [ ] Sync transport, Supabase schema/Auth/RLS, and conflict resolution.
- [ ] Rust WASM and Android bindings plus parity fixtures.
- [ ] Full trade lifecycle, account management, imports, analytics, and exports.
- [ ] Encrypted export/import and backup/recovery UX.

The journal can store and reload entries locally without a network connection after the web app has been installed/cached once, or immediately on Android after the app is installed. Cloud synchronization is not yet enabled. Browser data can be lost if the user clears site storage; export/backup protection is still pending.

## Working rules

- Inspect before changing existing data or production services.
- Keep credentials and personal financial data out of source control.
- Never deploy or alter production databases without an approved plan.
- Prefer small, verifiable implementation slices.
