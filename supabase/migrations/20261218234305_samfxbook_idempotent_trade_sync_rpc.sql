-- Applied to Supabase project xurlvhuqthdyrkggotao as migration
-- 20261218234305 / samfxbook_idempotent_trade_sync_rpc.
-- This is the exact third migration; it depends on the initial schema and RLS hardening.

drop policy if exists sync_receipts_select_own on public.sync_receipts;
drop policy if exists sync_receipts_insert_own on public.sync_receipts;
create policy sync_receipts_select_own on public.sync_receipts
  for select to authenticated
  using (user_id = (select auth.uid()) and private.has_workspace_role(workspace_id, array['owner','admin','editor','analyst','viewer']));
create policy sync_receipts_insert_own on public.sync_receipts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_workspace_role(workspace_id, array['owner','admin','editor']));
grant select, insert on public.sync_receipts to authenticated;
revoke update, delete on public.sync_receipts from anon, authenticated;

create or replace function public.apply_trade_sync_event(p_event jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_event_id uuid;
  v_workspace_id uuid;
  v_entity_id text;
  v_operation text;
  v_expected_version bigint;
  v_payload jsonb;
  v_existing public.sync_receipts%rowtype;
  v_trade public.journal_trades%rowtype;
  v_account_id uuid;
  v_instrument_id uuid;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if jsonb_typeof(p_event) <> 'object'
     or not (p_event ?& array['event_id','workspace_id','entity_id','operation','expected_version','payload']) then
    raise exception 'invalid sync event' using errcode = '22023';
  end if;

  v_event_id := (p_event->>'event_id')::uuid;
  v_workspace_id := (p_event->>'workspace_id')::uuid;
  v_entity_id := p_event->>'entity_id';
  v_operation := p_event->>'operation';
  v_expected_version := (p_event->>'expected_version')::bigint;
  v_payload := p_event->'payload';

  if v_entity_id is null or length(v_entity_id) not between 1 and 128
     or v_expected_version < 0
     or v_operation not in ('upsert','delete')
     or jsonb_typeof(v_payload) <> 'object' then
    raise exception 'invalid sync event fields' using errcode = '22023';
  end if;

  if not private.has_workspace_role(v_workspace_id, array['owner','admin','editor']) then
    raise exception 'workspace access denied' using errcode = '42501';
  end if;

  select * into v_existing from public.sync_receipts where event_id = v_event_id;
  if found then
    if v_existing.user_id <> v_uid or v_existing.workspace_id <> v_workspace_id then
      raise exception 'event ID already used' using errcode = '23505';
    end if;
    return v_existing.response;
  end if;

  if v_operation = 'delete' then
    select * into v_trade from public.journal_trades
     where id = v_entity_id and workspace_id = v_workspace_id for update;
    if not found then
      v_result := jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id,'version',0,'deleted',true);
    elsif v_trade.version <> v_expected_version then
      v_result := jsonb_build_object('event_id',v_event_id,'status','conflict','entity_id',v_entity_id,'server_version',v_trade.version);
    else
      update public.journal_trades set deleted_at = coalesce(deleted_at, now())
       where id = v_entity_id and workspace_id = v_workspace_id returning * into v_trade;
      v_result := jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id,'version',v_trade.version,'deleted',true);
    end if;
  else
    if not (v_payload ?& array['account_id','instrument_id','side','status','opened_at']) then
      raise exception 'trade payload missing required fields' using errcode = '22023';
    end if;
    v_account_id := (v_payload->>'account_id')::uuid;
    v_instrument_id := (v_payload->>'instrument_id')::uuid;
    if v_payload->>'side' not in ('long','short') or v_payload->>'status' not in ('open','closed','cancelled') then
      raise exception 'invalid trade side or status' using errcode = '22023';
    end if;
    if not exists(select 1 from public.trading_accounts a where a.id=v_account_id and a.workspace_id=v_workspace_id)
       or not exists(select 1 from public.instruments i where i.id=v_instrument_id and i.workspace_id=v_workspace_id) then
      raise exception 'account or instrument does not belong to workspace' using errcode = '23503';
    end if;

    select * into v_trade from public.journal_trades
     where id = v_entity_id and workspace_id = v_workspace_id for update;
    if not found then
      if v_expected_version <> 0 then
        v_result := jsonb_build_object('event_id',v_event_id,'status','conflict','entity_id',v_entity_id,'server_version',0);
      else
        insert into public.journal_trades
          (id,workspace_id,account_id,instrument_id,side,status,opened_at,closed_at,strategy_name,setup_name,notes)
        values
          (v_entity_id,v_workspace_id,v_account_id,v_instrument_id,v_payload->>'side',v_payload->>'status',
           (v_payload->>'opened_at')::timestamptz,nullif(v_payload->>'closed_at','')::timestamptz,
           nullif(v_payload->>'strategy_name',''),nullif(v_payload->>'setup_name',''),nullif(v_payload->>'notes',''))
        returning * into v_trade;
        v_result := jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id,'version',v_trade.version,'deleted',false);
      end if;
    elsif v_trade.version <> v_expected_version then
      v_result := jsonb_build_object('event_id',v_event_id,'status','conflict','entity_id',v_entity_id,'server_version',v_trade.version);
    else
      update public.journal_trades
         set account_id=v_account_id,instrument_id=v_instrument_id,side=v_payload->>'side',status=v_payload->>'status',
             opened_at=(v_payload->>'opened_at')::timestamptz,
             closed_at=nullif(v_payload->>'closed_at','')::timestamptz,
             strategy_name=nullif(v_payload->>'strategy_name',''),setup_name=nullif(v_payload->>'setup_name',''),
             notes=nullif(v_payload->>'notes',''),deleted_at=null
       where id=v_entity_id and workspace_id=v_workspace_id returning * into v_trade;
      v_result := jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id,'version',v_trade.version,'deleted',false);
    end if;
  end if;

  insert into public.sync_receipts(event_id,workspace_id,user_id,entity_type,entity_id,outcome,response)
  values(v_event_id,v_workspace_id,v_uid,'trade',v_entity_id,
         case when v_result->>'status'='accepted' then 'accepted' else 'conflict' end,v_result);
  return v_result;
end;
$$;
revoke all on function public.apply_trade_sync_event(jsonb) from public, anon;
grant execute on function public.apply_trade_sync_event(jsonb) to authenticated;
