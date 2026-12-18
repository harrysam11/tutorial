# SamFXBook 2.0 architecture

## Client

One Expo application uses React Native and TypeScript for Android and web. Platform-specific modules are isolated behind small interfaces; shared screens and journal workflows remain common. SDK 58 is the stable baseline selected for this implementation slice. SDK 59 is still in beta as of 2026-12-19 and is not used for the production baseline.

## Financial engine

Rust is the canonical financial calculation implementation. The finance-core crate currently contains a deterministic decimal-based linear-payoff adapter. It is configured to build as an ordinary Rust library, a C-compatible dynamic library, and a static library so that future WASM and Android JNI/UniFFI integration can use the same source. No bindings are wired into the app yet.

The existing TypeScript domain package remains in place as a compatibility and fixture layer during migration. Do not add new independent P&L formulas there. Cross-language parity fixtures are required before switching clients to Rust.

## Data and sync

Supabase is the planned managed backend: Auth, PostgreSQL, Row Level Security, private Storage, and Edge Functions. No Supabase project, credentials, migrations, or production data are connected or changed by this slice.

Offline persistence will be platform-specific: SQLite on Android and IndexedDB on web, behind a common repository/outbox contract. The current Expo screen is an interaction prototype; its entries are in-memory only and are lost on reload.

## Security and financial safety

- Never bundle a Supabase service-role key in the app.
- Apply RLS and tenant-scoped constraints before enabling cloud sync.
- Store decimal quantities/prices as strings at client/API boundaries and PostgreSQL NUMERIC in storage.
- Do not calculate financial P&L with JavaScript binary floating-point.
- Require explicit, versioned contract specifications and conversion provenance.
- No order execution, broker credential collection, custody, or withdrawals.
