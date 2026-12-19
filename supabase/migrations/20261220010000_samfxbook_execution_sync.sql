-- Authenticated, idempotent execution sync. This migration is for a clean bootstrap;
-- do not replay it manually against an already-migrated live project.
alter table public.trade_executions
  alter column fee_to_account_rate drop not null,
  alter column fee_to_account_rate drop default;

drop policy if exists executions_update on public.trade_executions;
create policy executions_update on public.trade_executions for update to authenticated
  using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
  with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));

drop policy if exists executions_delete on public.trade_executions;
create policy executions_delete on public.trade_executions for delete to authenticated
  using (private.has_workspace_role(workspace_id,array['owner','admin','editor']));

create or replace function public.apply_trade_execution_sync_event(p_event jsonb)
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
  v_payload jsonb;
  v_existing public.sync_receipts%rowtype;
  v_execution public.trade_executions%rowtype;
  v_trade_id text;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'authentication required' using errcode='28000'; end if;
  if jsonb_typeof(p_event)<>'object' or not (p_event ?& array['event_id','workspace_id','entity_id','operation','payload']) then
    raise exception 'invalid execution sync event' using errcode='22023';
  end if;
  v_event_id:=(p_event->>'event_id')::uuid;
  v_workspace_id:=(p_event->>'workspace_id')::uuid;
  v_entity_id:=p_event->>'entity_id';
  v_operation:=p_event->>'operation';
  v_payload:=p_event->'payload';
  if v_entity_id is null or length(v_entity_id) not between 1 and 128
     or v_operation not in ('upsert','delete') or jsonb_typeof(v_payload)<>'object' then
    raise exception 'invalid execution sync fields' using errcode='22023';
  end if;
  if not private.has_workspace_role(v_workspace_id,array['owner','admin','editor']) then
    raise exception 'workspace access denied' using errcode='42501';
  end if;
  select * into v_existing from public.sync_receipts where event_id=v_event_id;
  if found then
    if v_existing.user_id<>v_uid or v_existing.workspace_id<>v_workspace_id then
      raise exception 'event ID already used' using errcode='23505';
    end if;
    return v_existing.response;
  end if;

  if v_operation='delete' then
    delete from public.trade_executions where id=v_entity_id and workspace_id=v_workspace_id;
    v_result:=jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id,'deleted',true);
  else
    if not (v_payload ?& array['trade_id','action','occurred_at','quantity','price','fee_amount','fee_currency','source']) then
      raise exception 'execution payload missing required fields' using errcode='22023';
    end if;
    v_trade_id:=v_payload->>'trade_id';
    if v_payload->>'action' not in ('open','close','adjustment')
       or v_payload->>'source' not in ('manual','csv_import','broker_read_only')
       or (v_payload->>'quantity')::numeric<=0 or (v_payload->>'price')::numeric<=0
       or (v_payload->>'fee_amount')::numeric<0
       or (v_payload->>'fee_currency') !~ '^[A-Z]{3}$'
       or (v_payload->>'fee_to_account_rate' is not null
           and v_payload->>'fee_to_account_rate'<>'null'
           and (v_payload->>'fee_to_account_rate')::numeric<=0) then
      raise exception 'invalid execution values' using errcode='22023';
    end if;
    if not exists(select 1 from public.journal_trades t where t.id=v_trade_id and t.workspace_id=v_workspace_id) then
      raise exception 'parent trade does not belong to workspace' using errcode='23503';
    end if;
    select * into v_execution from public.trade_executions where id=v_entity_id and workspace_id=v_workspace_id;
    if found then
      if v_execution.trade_id<>v_trade_id then
        v_result:=jsonb_build_object('event_id',v_event_id,'status','conflict','entity_id',v_entity_id,'reason','execution_parent_mismatch');
      else
        update public.trade_executions set action=v_payload->>'action',
          occurred_at=(v_payload->>'occurred_at')::timestamptz,
          quantity=(v_payload->>'quantity')::numeric,price=(v_payload->>'price')::numeric,
          fee_amount=(v_payload->>'fee_amount')::numeric,fee_currency=v_payload->>'fee_currency',
          fee_to_account_rate=nullif(v_payload->>'fee_to_account_rate','null')::numeric,
          source=v_payload->>'source'
        where id=v_entity_id and workspace_id=v_workspace_id;
        v_result:=jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id);
      end if;
    else
      insert into public.trade_executions(id,workspace_id,trade_id,action,occurred_at,quantity,price,fee_amount,fee_currency,fee_to_account_rate,source)
      values(v_entity_id,v_workspace_id,v_trade_id,v_payload->>'action',(v_payload->>'occurred_at')::timestamptz,
        (v_payload->>'quantity')::numeric,(v_payload->>'price')::numeric,(v_payload->>'fee_amount')::numeric,
        v_payload->>'fee_currency',nullif(v_payload->>'fee_to_account_rate','null')::numeric,v_payload->>'source');
      v_result:=jsonb_build_object('event_id',v_event_id,'status','accepted','entity_id',v_entity_id);
    end if;
  end if;
  insert into public.sync_receipts(event_id,workspace_id,user_id,entity_type,entity_id,outcome,response)
  values(v_event_id,v_workspace_id,v_uid,'execution',v_entity_id,
    case when v_result->>'status'='accepted' then 'accepted' else 'conflict' end,v_result);
  return v_result;
end;
$$;
revoke all on function public.apply_trade_execution_sync_event(jsonb) from public,anon;
grant execute on function public.apply_trade_execution_sync_event(jsonb) to authenticated;
