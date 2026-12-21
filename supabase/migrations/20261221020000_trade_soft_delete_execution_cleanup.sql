-- Keep remote execution rows consistent with the local cascade when a trade is soft-deleted.
-- The parent row remains as a tombstone for sync/version conflict handling; child fills
-- are physically removed in the same transaction so a later pull cannot resurrect orphans.
create or replace function private.remove_trade_executions_on_soft_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    delete from public.trade_executions
     where workspace_id = new.workspace_id
       and trade_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trade_soft_delete_executions on public.journal_trades;
create trigger trade_soft_delete_executions
after update of deleted_at on public.journal_trades
for each row
when (old.deleted_at is null and new.deleted_at is not null)
execute function private.remove_trade_executions_on_soft_delete();

revoke all on function private.remove_trade_executions_on_soft_delete() from public, anon, authenticated;
