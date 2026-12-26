-- Add covering indexes for foreign keys flagged by Supabase's database linter.
-- These indexes improve joins and parent-row update/delete checks as data grows.
create index if not exists import_batches_created_by_idx
  on public.import_batches (created_by);
create index if not exists import_batches_workspace_account_idx
  on public.import_batches (workspace_id, account_id);
create index if not exists journal_trade_tags_workspace_tag_idx
  on public.journal_trade_tags (workspace_id, tag_id);
create index if not exists journal_trades_workspace_instrument_idx
  on public.journal_trades (workspace_id, instrument_id);
create index if not exists sync_receipts_user_id_idx
  on public.sync_receipts (user_id);
create index if not exists sync_receipts_workspace_id_idx
  on public.sync_receipts (workspace_id);
create index if not exists workspaces_created_by_idx
  on public.workspaces (created_by);
