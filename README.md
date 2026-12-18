# SamFXBook 2.0

A multi-user trading journal and analytics platform for manual traders. Independent product; not Myfxbook.

## Principles
- Journal and analytics first; Expo + React Native for Android and web.
- Rust financial core with decimal arithmetic and explicit instrument adapters.
- Supabase Auth/PostgreSQL/Edge Functions planned for cloud sync.
- Offline-first local writes, durable outbox, and conflict-aware sync.
- Optional AI; no trade execution, custody, or withdrawals.

## Current implementation
- [x] TypeScript decimal linear P&L foundation.
- [x] Expo/React Native journal dashboard.
- [x] Rust decimal financial-core crate and tests.
- [x] Android SQLite and web IndexedDB local journal.
- [x] Durable outbox for trade upserts and deletes.
- [x] Local editing and deletion.
- [x] Encrypted backup/restore: AES-256-GCM + PBKDF2-SHA256.
- [x] Sync engine contract: immutable event IDs, explicit acknowledgements, and conflict-preserving queue behavior.
- [x] Supabase workspace/RLS schema draft (review-only; not applied).
- [x] Web service-worker app-shell cache (requires first online visit).
- [ ] Verified Android/web builds and offline device/browser tests.
- [ ] Rust bindings and cross-language parity tests.
- [ ] Restore access to the intended Supabase project; review schema draft against its real migrations.
- [ ] Supabase Auth, RLS verification, idempotent batch RPC, sync transport, and conflict-resolution UI.
- [ ] Full lifecycle, accounts, imports, analytics, and reporting.

## Safety
Local journaling is independent of Supabase. Never ship service-role credentials to clients. Do not change production data without a reviewed migration and backup. Use decimal strings at client/API boundaries and PostgreSQL NUMERIC in storage. Never infer market contract specifications. No order execution or custody.

See [docs/architecture.md](docs/architecture.md) and [docs/offline-first.md](docs/offline-first.md).
