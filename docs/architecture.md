# SamFXBook 2.0 architecture

## Client

One Expo application uses React Native and TypeScript for Android and web. Shared journal workflows are common; platform storage is selected by Metro platform resolution.

## Financial engine

Rust is the canonical financial calculation implementation. The finance-core crate uses rust_decimal for deterministic linear-payoff calculations. WASM and Android bindings, plus parity fixtures, remain pending. The existing TypeScript domain remains during migration; do not add new divergent P&L formulas.

## Offline data

Android uses Expo SQLite and Android Keystore-backed Expo SecureStore for Supabase auth sessions (legacy AsyncStorage sessions migrate after secure write). Web uses IndexedDB and browser localStorage for sessions. Both persist journal entries, execution records, a durable outbox and explicit legacy-trade mappings. Additive schema upgrades preserve existing journal and outbox records. The web service worker caches the app shell after the first successful online visit. Exported backups are encrypted; the live local database is not encrypted at rest. See docs/offline-first.md.

## Cloud

The production Supabase project is `xurlvhuqthdyrkggotao` (Mumbai). Auth sign-in, personal-workspace onboarding, manual account/instrument setup, version-aware outbox push and workspace-scoped pull are implemented. PostgreSQL schema, RLS policies and idempotent authenticated sync RPCs are checked in. The client uses only the publishable/anon key. No service-role key is shipped in the app.

CI now starts a disposable local Supabase stack from the checked-in migration chain and runs clean bootstrap, real Auth-issued JWT HTTP tests, privilege assertions, and workspace-isolation/sync tests. These tests cover user/workspace isolation, role enforcement, idempotency, stale-version conflicts, and cross-workspace references. They verify the local migration chain and API behavior, not hosted production parity or full browser/Android device E2E behavior.

Cloud sync is available behind explicit mapping and user action. The account panel loads workspace memberships and supports active workspace selection and additional personal workspace creation. Explicit local-vs-server conflict resolution is implemented for both IndexedDB and SQLite storage adapters. Automated authenticated multi-user integration and clean local migration bootstrap now pass in CI. Physical browser/Android offline-reconnect tests, full platform backup/restore verification, and production migration parity remain release gates. Private Storage and Edge Functions are not configured.

## Security and financial safety

- Never bundle a Supabase service-role key in the app.
- RLS and tenant-scoped constraints protect workspace data; verify this with disposable authenticated users before release.
- Monetary values cross client/API boundaries as decimal strings and are stored as PostgreSQL NUMERIC.
- Require explicit, versioned contract specifications and conversion provenance.
- No order execution, broker credential collection, custody or withdrawals.
