# SamFXBook 2.0

An offline-first, multi-user trading journal and analytics app for manual traders. It is an independent product, not Myfxbook.

## Current implementation

- Expo + React Native client targeting Android and web.
- Local journal storage: SQLite on Android and IndexedDB on web.
- Create, edit, delete, list and count-based journal analytics.
- Durable local outbox for upserts and deletion tombstones.
- Optional Supabase password sign-in, workspace selection/creation, and user-triggered cloud sync.
- Explicit legacy-trade mapping to workspace, account and instrument; no broker metadata is guessed.
- Version-aware sync with idempotent events, pull/merge, pending-local protection and explicit conflict resolution.
- Encrypted backup/restore using AES-256-GCM and PBKDF2-SHA256; restore validates records and rejects ID collisions rather than overwriting.
- Web app-shell caching after the first successful online visit.
- TypeScript decimal P&L foundation and a Rust finance-core crate with tests. The Rust core is not yet integrated into the UI.

## Verification status

CI enforces a clean npm dependency audit (low severity and above), TypeScript, Vitest and Rust tests, and exports both web and Android JavaScript bundles. Expo Doctor is pinned to a specific version. A green CI run verifies these automated checks; it does not prove a signed native Android APK, device behavior, production authentication isolation, or end-to-end sync against real accounts.

The current PR still requires:
- A disposable clean Supabase project test of the reconstructed migrations and schema/policy parity.
- Authenticated two-user/two-workspace isolation, role enforcement, idempotency and version-conflict integration tests.
- Android and browser testing of offline recovery, interrupted sync, deletion tombstones and storage upgrades.
- Backup/restore testing on both platforms, including wrong passphrase, tampering and ID collisions.
- Production configuration, signed Android build and recovery verification.

## Financial-data boundaries

Count-based win/loss analytics are available. Malformed closed rows are flagged for review and excluded from win-rate outcomes. Monetary P&L is not presented as complete: correct calculations need user-declared instrument specifications, contract multipliers, fees, and FX conversion inputs where applicable. The current journal does not yet provide full execution history, partial fills, fee capture, tagging, or import workflows.

No broker order execution, credential storage, custody, withdrawals or automatic trading is included. Never put Supabase service-role keys or other privileged secrets in the client. Local working databases are not separately encrypted at rest; encrypted backup protection does not change that boundary.

## Local development

From the repository root:

```sh
npm install
npm run typecheck
npm test
cargo test --manifest-path crates/finance-core/Cargo.toml
cd apps/client
npx expo start
```

Use only the Supabase public/publishable client key in the app environment. Account creation is intentionally not exposed in the app; users must be provisioned or invited by an administrator.

See [architecture](docs/architecture.md), [offline-first behavior](docs/offline-first.md), [sync protocol](docs/sync-protocol.md), and [recovery inventory](docs/recovery-status.md).
