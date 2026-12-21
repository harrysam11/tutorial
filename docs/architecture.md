# SamFXBook 2.0 architecture

## Client

One Expo application uses React Native and TypeScript for Android and web. Shared journal workflows are common; platform storage is selected by Metro platform resolution.

## Financial engine

Rust is the canonical financial calculation implementation. The finance-core crate uses rust_decimal for deterministic linear-payoff calculations. WASM and Android bindings, plus parity fixtures, remain pending. The existing TypeScript domain remains during migration; do not add new divergent P&L formulas.

## Offline data

Android uses Expo SQLite. Web uses IndexedDB. Both persist journal entries, execution records, a durable outbox and explicit legacy-trade mappings. Additive schema upgrades preserve existing journal and outbox records. The web service worker caches the app shell after the first successful online visit. Exported backups are encrypted; the live local database is not encrypted at rest. See docs/offline-first.md.

## Cloud

The production Supabase project is `xurlvhuqthdyrkggotao` (Mumbai). Auth sign-in, personal-workspace onboarding, manual account/instrument setup, version-aware outbox push and workspace-scoped pull are implemented. PostgreSQL schema, RLS policies and idempotent authenticated sync RPCs are checked in. The client uses only the publishable/anon key. No service-role key is shipped in the app.

A separate disposable project, `ymrsswpyhwfnqszqveat`, was created for migration inspection and limited SQL checks. It has no Auth users; it has not completed authenticated role/isolation tests. The migration set applied there included a repair migration and is not yet proof of a clean, reproducible bootstrap from the repository migration chain. Do not treat this disposable project's state as production verification.

Cloud sync is available behind explicit mapping and user action. The account panel loads workspace memberships and supports active workspace selection and additional personal workspace creation. Explicit local-vs-server conflict resolution is implemented for both IndexedDB and SQLite storage adapters. Authenticated multi-user integration, clean-project migration bootstrap, platform offline/reconnect tests and complete backup/restore verification remain pending. Private Storage and Edge Functions are not configured.

## Security and financial safety

- Never bundle a Supabase service-role key in the app.
- RLS and tenant-scoped constraints protect workspace data; verify this with disposable authenticated users before release.
- Monetary values cross client/API boundaries as decimal strings and are stored as PostgreSQL NUMERIC.
- Require explicit, versioned contract specifications and conversion provenance.
- No order execution, broker credential collection, custody or withdrawals.
