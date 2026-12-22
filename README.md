# SamFXBook 2.0

An offline-first, multi-user trading journal and analytics app for manual traders. It is an independent product, not Myfxbook.

## Current implementation

- Expo + React Native client targeting Android and web.
- Local journal storage: SQLite on Android and IndexedDB on web.
- Create, edit, delete and list journal trades; count-based journal analytics and review tags.
- Durable local outbox for upserts and deletion tombstones.
- Optional Supabase password sign-in, workspace selection/creation, and user-triggered cloud sync.
- Explicit legacy-trade mapping to workspace, account and instrument; no broker metadata is guessed.
- Version-aware sync with idempotent events, pull/merge, pending-local protection and explicit conflict resolution.
- Universal CSV/TSV/XLSX import with custom column mapping, worksheet selection, row preview, duplicate detection, reusable local templates and preserved source metadata.
- Encrypted backup/restore using AES-256-GCM and PBKDF2-SHA256; restore validates records and rejects ID collisions rather than overwriting.
- Web app-shell caching after the first successful online visit.
- Execution ledger with partial opening/closing fills, fee capture by currency and FIFO realized gross P&L when the complete execution history is available; legacy trades use the confirmed trade-header calculation.
- User-confirmed instrument multipliers and quote-to-account FX rates; profiles are included in encrypted backups and can be synced manually to workspace instruments with version checks. Ambiguous multi-account mappings remain local.
- TypeScript decimal P&L foundation and a Rust finance-core crate with tests. The Rust core is not yet integrated into the UI.

## Verification status

CI enforces a clean npm dependency audit (low severity and above), TypeScript, Vitest and Rust tests, and exports both web and Android JavaScript bundles. Expo Doctor is pinned to a specific version. A green CI run verifies these automated checks; it does not prove a signed native Android APK, device behavior, production authentication isolation, or end-to-end sync against real accounts.

Production Supabase still needs the existing anonymous-privilege hardening migration applied after approval: read-only inspection found RLS enabled on all 10 public tables, but 9 still grant table privileges to `anon`, and two private trigger helpers remain executable by `anon`. No production change has been made. See [security posture](docs/security-posture.md).\n\nThe current PR still requires:
- A disposable clean Supabase project test of the reconstructed migrations and schema/policy parity.
- Authenticated two-user/two-workspace isolation, role enforcement, idempotency and version-conflict integration tests.
- Android and browser testing of offline recovery, interrupted sync, deletion tombstones and storage upgrades.
- Backup/restore testing on both platforms, including wrong passphrase, tampering and ID collisions.
- Production configuration, signed Android build and recovery verification.

## Financial-data boundaries

Count-based win/loss analytics are available. Malformed closed rows are flagged for review and excluded from win-rate outcomes. Gross monetary P&L requires user-confirmed instrument multipliers and quote-to-account FX rates. When opening and closing execution fills are present and quantity-balanced, realized gross P&L is matched FIFO; otherwise a closed trade with no execution rows uses its trade-header entry, exit and quantity. Incomplete execution histories and adjustment rows are excluded. Fees are captured and summarized by currency but are not deducted; swaps, funding and historical FX rates are not included. No contract specifications or FX rates are inferred.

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

### Web-first deployment

The Expo web target is explicitly configured as a single-page app for static hosting. For Vercel, set the project Root Directory to `apps/client`; the checked-in `apps/client/vercel.json` builds with `npx expo export --platform web`, serves `dist`, and rewrites deep links to the SPA entry point.

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel environment only when cloud sync is enabled. Use the publishable/anon key, never a service-role or secret key. Local journaling remains available without cloud configuration. Deployments are intentionally not triggered by this repository workflow.

Account creation is intentionally not exposed in the app; users must be provisioned or invited by an administrator.

See [architecture](docs/architecture.md), [offline-first behavior](docs/offline-first.md), [sync protocol](docs/sync-protocol.md), and [recovery inventory](docs/recovery-status.md).
