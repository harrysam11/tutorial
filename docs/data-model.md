# Core data model

## Deployed tenant boundary

The deployed SamFXBook Supabase schema uses `workspaces` as the tenant boundary and `workspace_members` for role membership. Authorization is based on authenticated user IDs and membership rows, not user-editable profile metadata. Roles are `owner`, `admin`, `editor`, `analyst`, and `viewer`.

## Deployed tables

- **workspaces** — tenant root, name, creator and timestamps.
- **workspace_members** — workspace/user/role membership.
- **trading_accounts** — workspace-owned account label, broker label, account type, base currency and timezone; no broker credentials.
- **instruments** — symbol, asset class, quote currency, calculation adapter and versioned JSON specification.
- **journal_trades** — workspace/account/instrument references, long/short, lifecycle status/timestamps, strategy/setup/notes, server version and soft-delete timestamp.
- **trade_executions** — immutable execution/fill rows with open/close/adjustment action, quantity, price, fee amount/currency/conversion rate and source provenance.
- **trade_tags** and **journal_trade_tags** — workspace-owned tags and trade associations.
- **import_batches** — import metadata and status.
- **sync_receipts** — immutable per-event response receipts; direct client update/delete is revoked.

RLS is enabled on all ten public tables. Composite workspace foreign keys prevent a trade or execution from referencing an account, instrument or parent trade in another workspace.

## Ledger invariants

1. Executions preserve partial fills and fees; corrections use explicit adjustment records.
2. Monetary and quantity values use PostgreSQL NUMERIC and API decimal strings.
3. Timestamps are UTC; the account IANA timezone defines reporting boundaries.
4. A trade cannot reference an account or instrument outside its workspace.
5. RLS policies enforce workspace role boundaries. Update policies include both USING and WITH CHECK predicates.
6. No browser/mobile client receives service-role or secret API keys.
7. Trade `version` and `updated_at` are server-controlled.

## Current client gap

The existing local-first app still stores a simplified `JournalTrade` with symbol, side, entry, exit and quantity. It has not yet migrated that data into the deployed account/instrument/execution model. Preserve local records during this migration; do not infer contract multipliers, FX conversion rates, pip values, or instrument metadata from symbol names.

Confirmed instrument multiplier/FX profiles remain local until the user manually syncs. When the symbol is mapped to one unambiguous workspace instrument and one local account, the profile is stored under `instruments.specification.samfxbook_confirmed_specs` with `specification_version` compare-and-swap. Conflicting profiles or multi-account ambiguity are not overwritten or guessed.

## Related sync implementation

See `docs/sync-protocol.md` for the deployed RPC event contract and remaining client integration gates. The third migration is recorded in `docs/samfxbook-trade-sync-rpc.sql`; it depends on the first two migrations applied directly to the Supabase project.
