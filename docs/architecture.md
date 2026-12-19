# SamFXBook 2.0 architecture

## Client
One Expo application uses React Native and TypeScript for Android and web. Shared journal workflows are common; platform storage is selected by Metro platform resolution.

## Financial engine
Rust is the canonical financial calculation implementation. The finance-core crate uses rust_decimal for deterministic linear-payoff calculations. WASM and Android bindings, plus parity fixtures, remain pending. The existing TypeScript domain remains during migration; do not add new divergent P&L formulas.

## Offline data
Android uses Expo SQLite. Web uses IndexedDB. Both expose the same storage contract and persist journal entries plus a durable outbox. A versioned mapping store has been added for explicit workspace/account/instrument associations for legacy entries; this does not automatically migrate or upload those entries. The web service worker caches the app shell and same-origin static assets after the first online visit. See docs/offline-first.md.

## Cloud
A dedicated Supabase project (`xurlvhuqthdyrkggotao`, Mumbai) is active. Auth sign-in and personal-workspace onboarding are present in the client. PostgreSQL schema, workspace RLS policies, and an idempotent authenticated trade-sync RPC have been applied. The client does not yet have a complete domain mapping, RPC transport, server pull/merge, or conflict-resolution workflow, so cloud trade sync remains disabled. No service-role key is shipped in the app. Private Storage and Edge Functions are not yet configured.

## Security and financial safety
- Never bundle a Supabase service-role key in the app.
- Apply RLS and tenant-scoped constraints before enabling cloud sync.
- Store monetary values as decimal strings at client/API boundaries and PostgreSQL NUMERIC in storage.
- Require explicit, versioned contract specifications and conversion provenance.
- No order execution, broker credential collection, custody, or withdrawals.
