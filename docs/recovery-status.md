# Recovery inventory

Updated: 2026-12-18

## Known original SamFXBook backend

- Supabase project ref: `lfqjjooqyllkslfnapsq`
- Project URL: `https://lfqjjooqyllkslfnapsq.supabase.co`
- Previously recorded Edge Functions:
  - `telegram-webhook`
  - `telegram-api`
  - `admin-api`
  - `razorpay-verify`
  - `telegram-register-webhook`
- Previously recorded Telegram tables:
  - `telegram_linking_tokens`
  - `telegram_accounts`
  - `telegram_deliveries`
- Telegram webhook authentication used the `x-telegram-bot-api-secret-token` header and `TELEGRAM_WEBHOOK_SECRET` environment variable. Never commit the secret value.
- Previous local source path: `/data/new-volume-backup/Sam/Document/samfxbook` (not currently accessible in this workspace).

## Related SamFXNews integration paths

- `apps/backend/services/telegram_bot/handlers/start.py`
- `apps/backend/telegram_worker.py`
- `apps/backend/core/config.py`

The linking flow was recorded as Telegram `/start {linking_token}`, with notifications only. Preserve the separation between account linking and notification delivery; do not add trading or account-control actions to the bot.

## Current access result

The currently connected Supabase integration can list projects `ecom` and `overview`, both reporting `INACTIVE`. The original project ref `lfqjjooqyllkslfnapsq` is not in that list. Direct metadata, Edge Function, migration, and URL lookups against the original ref return a permission error.

This is an access/connection limitation, not evidence that the original project or its data has been deleted. Do not resume, migrate, overwrite, or recreate a backend until the owning Supabase connection is available and the existing schema has been inspected.

## Recovery gates

1. Restore authorized read access to project ref `lfqjjooqyllkslfnapsq`.
2. Export/inspect schema, migration history, RLS policies, triggers, storage buckets, Edge Function source/configuration, and relevant logs.
3. Verify which Telegram functions/tables are still deployed and whether the webhook secret is present in Supabase secrets without exposing its value.
4. Map recovered schema to the new domain model; preserve user/trade records and IDs where possible.
5. Only then prepare additive, reviewed migrations and a tested data migration plan.

## Important exclusions

- Do not store Supabase service-role keys, Telegram bot tokens, webhook secrets, Razorpay secrets, or user financial data in this repository.
- Do not deploy or alter the existing project as part of recovery inspection.
- Do not assume the recorded Razorpay function is needed in the journal product; verify its purpose and current usage before retaining it.
