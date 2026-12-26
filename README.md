# SamFXBook 2.0

An offline-first, multi-user trading journal and analytics app for manual traders. It is an independent product, not Myfxbook.

## Current implementation

- Expo + React Native client targeting Android and web.
- Local journal storage: SQLite on Android and IndexedDB on web.
- Create, edit, delete and list journal trades; count-based journal analytics and review tags.
- Durable local outbox for upserts and deletion tombstones.
- Optional Supabase password sign-in, workspace selection/creation, and user-triggered cloud sync.
- Android Supabase sessions use Android Keystore-backed Expo SecureStore with one-time migration from legacy AsyncStorage; web sessions remain in localStorage.
- Explicit legacy-trade mapping to workspace, account and instrument; no broker metadata is guessed.
- Version-aware sync with idempotent events, pull/merge, pending-local protection and explicit conflict resolution.
- Universal CSV/TSV/XLSX import with custom column mapping, worksheet selection, row preview, duplicate detection, reusable local templates and preserved source metadata.
- Workspace-scoped trading account profiles for manual, demo, live and funded accounts, protected by the existing Supabase workspace roles.
- Offline prop-firm rule calculator for manually entered daily/overall loss limits and profit targets; estimates are not live breach detection.
- Offline sequential OHLC replay from validated CSV data, with timestamp and OHLC integrity checks.
- Structured offline ICT setup playbooks with user-checked pre-trade criteria and locally saved checklists; no automated chart detection or signal generation.
- Encrypted backup/restore using AES-256-GCM and PBKDF2-SHA256; restore validates records and rejects ID collisions rather than overwriting.
- Web app-shell caching after the first successful online visit.
- Execution ledger with partial opening/closing fills, fee capture by currency and FIFO realized gross P&L when the complete execution history is available; legacy trades use the confirmed trade-header calculation.
- User-confirmed instrument multipliers and quote-to-account FX rates; profiles are included in encrypted backups and can be synced manually to workspace instruments with version checks. Ambiguous multi-account mappings remain local.
- TypeScript decimal P&L foundation and a Rust finance-core crate with tests. The Rust core is not yet integrated into the UI.
- Optional per-user FMP economic-calendar fetch, Vault-encrypted Telegram bot credential storage with user-triggered test/aggregate-summary delivery, and external AI reflection coach. Each user supplies their own provider credentials; no shared provider API secrets are required in Supabase. Local CSV calendar import and the built-in rules coach remain available offline.
- User-confirmed OHLC excursion analysis from local chart CSVs. Entry/exit timestamps must align with complete candle boundaries; gaps and timezone-ambiguous timestamps are rejected. Results are previewed before replacing manual MFE/MAE fields, and remain estimates because OHLC bars do not reveal intrabar price order.

## Verification status

The latest CI run on the current implementation passed the dependency audit (**0 reported npm vulnerabilities**), TypeScript, Vitest, backup/restore validation, Rust tests, Expo web and Android exports, and Expo Doctor (20/20 checks). The disposable Supabase job also passed a clean migration bootstrap, Auth-issued JWT HTTP tests, database privilege assertions, and workspace-isolation/sync integrity tests.

The CI toolchain is patched to Node.js 24.24.0, Expo SDK 58.1.5, Supabase JS 2.121.0, Supabase CLI 3.8.0, @noble/ciphers 2.5.0 and @noble/hashes 2.5.1. A committed npm lockfile is installed with npm ci. These versions were checked against their published releases. The app is still not certified as a signed Android release or as fully tested on physical Android/browser devices.

Before production release:
- Run browser and physical Android tests for offline/reconnect, interrupted sync, tombstones, execution rows, sync receipts and conflict resolution.
- Verify backup/restore on real platforms, including wrong passphrase, tampering and ID collisions.
- Compare the checked-in migration schema/policies with the hosted production catalog. The production privilege-hardening migration remains approval-gated and has not been applied.
- Verify production environment configuration and a signed Android build.

A green CI run proves the automated checks above, not production database parity, device-level behavior, or that an already deployed environment has been patched.
## Financial-data boundaries

Count-based win/loss analytics are available. Malformed closed rows are flagged for review and excluded from win-rate outcomes. Gross monetary P&L requires user-confirmed instrument multipliers and quote-to-account FX rates. When opening and closing execution fills are present and quantity-balanced, realized gross P&L is matched FIFO; otherwise a closed trade with no execution rows uses its trade-header entry, exit and quantity. Incomplete execution histories and adjustment rows are excluded. Fees are captured and summarized by currency but are not deducted; swaps, funding and historical FX rates are not included. No contract specifications or FX rates are inferred.

No broker order execution, broker credential storage, custody, withdrawals or automatic trading is included. Telegram is a separate optional user-supplied integration: its bot token is stored encrypted in Supabase Vault, never in ordinary journal tables or the client. Never put Supabase service-role keys or other privileged secrets in the client. Local working databases are not separately encrypted at rest; encrypted backup protection does not change that boundary.

## Local development

From the repository root:

```sh
npm ci
npm run typecheck
npm test
cargo test --manifest-path crates/finance-core/Cargo.toml
cd apps/client
npx expo start
```

### Web-first deployment

The Expo web target is explicitly configured as a single-page app for static hosting. For Vercel, set the project Root Directory to `apps/client`; the checked-in `apps/client/vercel.json` builds with `npx expo export --platform web`, serves `dist`, and rewrites deep links to the SPA entry point.

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel environment only when cloud sync is enabled. Use the publishable/anon key, never a service-role or secret key. Local journaling remains available without cloud configuration. Deployments are intentionally not triggered by this repository workflow.

Account creation is intentionally not exposed in the app; users must be provisioned or invited by an administrator.

See [architecture](docs/architecture.md), [offline-first behavior](docs/offline-first.md), [sync protocol](docs/sync-protocol.md), and [recovery inventory](docs/recovery-status.md).
