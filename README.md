# SamFXBook 2.0

A multi-user trading journal and performance analytics platform for manual traders. SamFXBook is an independent product; it is not Myfxbook.

## Product principles

- Journal and analytics first; simple, fast workflows across web and Android.
- Support multiple markets and asset classes through explicit calculation adapters.
- Multi-user workspaces with private-by-default personal data and role-based access.
- Hybrid online/offline operation with durable local queues and conflict-aware synchronization.
- Optional AI assistance, always opt-in; AI is not required for core workflows.
- No trade execution, custody, withdrawal, or broker credential storage.

## Technology

- **Client:** React Native + Expo + TypeScript, shared across Android and web.
- **Financial engine:** Rust with rust_decimal; one canonical calculation implementation.
- **Backend:** Supabase Auth, PostgreSQL, private Storage, and Edge Functions.
- **Offline storage (planned):** SQLite on Android and IndexedDB on web, with a durable outbox.
- **Tests:** Vitest, Rust unit tests, cross-language financial fixtures, and Playwright.

See docs/architecture.md for component boundaries and implementation status.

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

- **P0 — Recovery and foundation:** verify available source, database, integrations, product decisions, and recovery material.
- **P1 — Financial core:** auth, workspaces, accounts, instruments, executions, journal, and deterministic calculations.
- **P2 — Offline and insight:** local persistence, outbox sync, conflict handling, imports, analytics, reviews, and exports.
- **P3 — Integrations and collaboration:** role management, Telegram notifications, and carefully scoped read-only integrations.
- **P4 — Optional advanced tools:** AI coach, replay, and backtesting only after core correctness and opt-in controls.

## Current implementation status

- [x] TypeScript monorepo and decimal linear-P&L foundation.
- [x] Draft Expo client for Android + web with dashboard and quick journal interaction.
- [x] Rust decimal financial-core crate and linear-adapter unit tests.
- [ ] Persistent offline storage and sync outbox.
- [ ] Rust WASM and Android bindings; parity fixtures with the existing TypeScript adapter.
- [ ] Supabase schema, Auth, RLS, and Edge Functions.
- [ ] Complete journal lifecycle, imports, analytics, and multi-user workspace UI.

The current client is a UI prototype: quick entries are in-memory only. Rust is not yet wired into the app. No Supabase project or production database has been modified. A draft pull request remains open for review.

## Working rules

- Inspect before changing existing data or production services.
- Keep credentials and personal financial data out of source control.
- Do not deploy, alter production databases, or connect live broker accounts without explicit approval.
- Prefer small, verifiable implementation slices over repeated audit cycles.
