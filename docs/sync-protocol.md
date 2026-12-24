# Cloud sync protocol

## Deployed backend

The SamFXBook Supabase project `xurlvhuqthdyrkggotao` (Mumbai, PostgreSQL 17) has four applied migrations:
- `20261218234128_samfxbook_initial_journal_schema`
- `20261218234139_samfxbook_rls_policy_hardening`
- `20261218234305_samfxbook_idempotent_trade_sync_rpc`
- `20261219001922_samfxbook_preserve_legacy_trade_values`

The schema includes workspaces, memberships, trading accounts, instruments, journal trades, executions, tags, tag mappings, import batches and sync receipts. RLS is enabled on all ten tables. The authenticated `public.apply_trade_sync_event(jsonb)` RPC is SECURITY INVOKER and checks editor-level workspace membership, account/instrument workspace ownership, expected server version and idempotent event receipts.

The fourth migration adds nullable numeric `entry_price`, `exit_price`, and `quantity` columns to journal_trades and extends the RPC to persist those values. Existing rows are not backfilled with invented values. Closed legacy records retain a NULL `closed_at` when the source never recorded a close timestamp.\n\nProduction privilege hardening remains pending: the existing `20261221040000_public_api_privilege_hardening.sql` file is not among the four migrations applied to production. Read-only catalog inspection found 9 of 10 public tables still grant table privileges to `anon` and two private trigger helpers remain executable by `anon`; RLS is enabled on all 10 tables and there are no anon policies on the instruments table. Do not claim the privilege hardening is complete until the migration is explicitly approved, applied, and the assertion script passes on production.

The latest Supabase platform checks completed for security, performance and health. The current informational performance findings are seven foreign keys without covering indexes and seven indexes reported unused. The unused-index findings are expected to be inconclusive while the project tables are empty; do not drop indexes based on this observation alone. Platform checks do not replace authenticated integration tests.

**Migration reproducibility note:** all ten versioned migration files are present under `supabase/migrations/`. The first three were reconstructed from the live catalog and the previously retained RPC draft because their original SQL text was not preserved; they are marked in-file as reconstructed, not byte-for-byte originals. The fourth is the applied additive migration; the later migrations add execution sync, deletion/tombstone protections, public API privilege hardening, and trade review metadata sync. The tenth migration permits a workspace creator to read their just-created workspace while the initial owner membership is inserted, without exposing it to other users. CI on 2026-12-24 started a fresh local Supabase stack, applied all ten migrations, reset the database from the committed migration set, and passed both database assertion suites. This proves clean bootstrap in the disposable local environment; it does not prove hosted production parity. The hosted production project still records only its first four migrations, and no production migration was applied.

## Client flow

1. User signs in with Supabase Auth. The app uses only the publishable/anon key.
2. The app loads all workspace memberships and allows the user to select the active workspace or create another personal workspace. The selected workspace preference is stored locally per authenticated user and restored only if that user still has membership.
3. User explicitly creates/reuses a manual trading account and an instrument per symbol, declaring account base currency, asset class and quote currency, or enters existing IDs.
4. The resulting workspace/account/instrument mapping is stored locally in SQLite or IndexedDB.
5. The sync transport submits each immutable outbox event to `apply_trade_sync_event`.
6. The client acknowledges only exact event IDs accepted by the server. Conflicts and unmapped events remain queued.
7. Pull reads workspace-visible journal rows through RLS and merges them locally. Local rows with pending outbox events are protected from remote overwrite.
8. Confirmed instrument calculation profiles can be synced manually through the workspace instrument's versioned `specification` JSON. A compare-and-swap version check prevents overwriting a concurrent change; conflicting confirmations fail closed. Profiles without an unambiguous single-account mapping remain local.

## Event contract

Each RPC event contains:
- `event_id`: immutable UUID derived from the local outbox event ID.
- `workspace_id`: workspace tenant.
- `entity_id`: stable client trade ID.
- `operation`: `upsert` or `delete`.
- `expected_version`: last server version observed; `0` only for a new trade.
- `payload`: for upsert, `account_id`, `instrument_id`, `side`, `status`, `opened_at`, `entry_price`, `quantity`, optional `exit_price`, and nullable `closed_at`. Delete uses a small object payload.

The RPC returns `accepted` with the new version or `conflict` with the current server version. Server triggers own version increments and updated_at. Deletes create tombstones. Replaying the same event under its original user/workspace returns the stored receipt.

## Conflict and unsupported-state behavior

- Unmapped local records are not uploaded.
- Server-version conflicts remain in the local outbox.
- Pull does not overwrite a local record while that entity has a pending outbox event.
- Pull holds unsupported remote cancelled records, closed records without an exit price, incomplete financial values, and records whose instrument symbol cannot be resolved.
- Version conflicts have explicit **Keep local & retry** and confirmed **Use server copy** actions. A deletion tombstone cannot be silently overwritten.
- Unsupported remote records remain blocked from acceptance. Missing/invalid entry price or quantity and unsupported closed/cancelled states are not converted into fabricated values.
- The simplified local model has no close timestamp, fees, partial fills, strategy/setup/notes, or full execution history. Those fields are not fabricated or silently derived.

## Offline and recovery guarantees

- Local journal entries remain usable without a network.
- SQLite/IndexedDB store an immutable outbox with unique event IDs.
- Only accepted event IDs are removed from the outbox.
- Network errors, malformed RPC responses and conflicts leave affected events queued.
- Web app-shell caching requires one successful online visit; Android can work offline after installation.
- Browser/site-data clearing, storage eviction or uninstall can remove local data. Exported backups are encrypted; the live SQLite/IndexedDB working database is not encrypted at rest.
- Backup v1 exports journal trades, not the complete cloud workspace/account/instrument schema. Keep a separate database backup for cloud recovery.

## Financial and product boundaries

- Prices and quantities are passed as decimal strings and stored as PostgreSQL NUMERIC.
- No contract multiplier, lot size, pip value, FX conversion, fees or closing timestamp is inferred.
- The instrument adapter is marked manual-only until a verified instrument specification exists.
- No broker credentials, signing keys, order placement, custody or withdrawals are part of this system.
- P&L calculation remains restricted to explicitly configured calculation adapters. Confirmed profiles are workspace-level instrument metadata, not broker-specific guarantees; ambiguous multi-account mappings are not uploaded. FIFO realized P&L is used only when opening/closing fills are complete and quantity-balanced. Fees are reported separately and are not deducted; historical FX, swaps and funding are not included.

## Explicit conflict resolution

Version conflicts are surfaced with the local pending event and a freshly fetched server snapshot. No side is selected automatically.

- **Keep local & retry** fetches the latest server version, updates the local workspace/account/instrument mapping to the server-owned references, creates a fresh outbox event UUID (the previous conflict receipt is immutable), and retries the local journal values against the new expected version. A server deletion tombstone cannot be overwritten through this action.
- **Use server copy** requires a second confirmation, removes pending outbox events for that trade, and atomically applies the supported remote record and mapping locally. A server deletion tombstone removes the local row and pending event while retaining its version mapping.
- If a remote record changes again during the retry, the conflict remains visible and must be reviewed again.
- The local and remote resolution operations are implemented in both IndexedDB and SQLite storage adapters.

## Release verification still required

1. CI now applies all nine migrations to a fresh disposable local Supabase database, runs a reset from the committed migration set, and passes the security-privilege and workspace-isolation/sync SQL assertions. Still compare the resulting schema, constraints, policies and RPC definitions with the hosted production catalog before any production migration approval. Do not replay migrations against the existing production project.
2. The SQL fixture verifies simulated authenticated-role/JWT-claim isolation, viewer restrictions, owner sync, event replay/idempotency, stale-version conflicts and cross-workspace references. CI also runs `supabase/tests/auth_http_sync.mjs`: it creates disposable Auth users, signs in to obtain real Auth-issued JWTs, and verifies workspace creation, owner/viewer access, trade sync, idempotency, version conflicts and cross-workspace denial through the local HTTP APIs. Still exercise the complete client-level sync/offline-reconnect flow in actual browser and Android environments.
3. Run Android SQLite and browser IndexedDB offline/reconnect tests, including interrupted uploads, tombstones, local pending edits and storage reload.
4. Exercise encrypted backup/restore on actual platforms, including wrong passphrase, tampered ciphertext, duplicate IDs and conflicting IDs.
5. Verify the actual deployed web and signed Android release builds with the configured environment and documented recovery process.
