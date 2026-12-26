-- Preserve the original journal's entry, exit and quantity values exactly.
-- Closed legacy rows have no reliable close timestamp; closed_at intentionally remains NULL.
alter table public.journal_trades add column if not exists entry_price numeric check (entry_price is null or entry_price > 0);
alter table public.journal_trades add column if not exists exit_price numeric check (exit_price is null or exit_price > 0);
alter table public.journal_trades add column if not exists quantity numeric check (quantity is null or quantity > 0);

-- Extend the already-installed invoker RPC without changing its RLS/authorization logic.
do $$
declare v text; old text;
begin
  v := pg_get_functiondef('public.apply_trade_sync_event(jsonb)'::regprocedure);
  old := $q$if not (v_payload ?& array['account_id','instrument_id','side','status','opened_at']) then$q$;
  if position(old in v)=0 then raise exception 'required-fields pattern not found'; end if;
  v := replace(v,old,$q$if not (v_payload ?& array['account_id','instrument_id','side','status','opened_at','entry_price','quantity']) then$q$);
  old := $q$if v_payload->>'side' not in ('long','short')$q$;
  if position(old in v)=0 then raise exception 'validation pattern not found'; end if;
  v := replace(v,old,$q$if (v_payload->>'entry_price')::numeric <= 0 or (v_payload->>'quantity')::numeric <= 0 then
      raise exception 'entry price and quantity must be positive' using errcode = '22023';
    end if;
    if nullif(v_payload->>'exit_price','') is not null and (v_payload->>'exit_price')::numeric <= 0 then
      raise exception 'exit price must be positive' using errcode = '22023';
    end if;
    if v_payload->>'side' not in ('long','short')$q$);
  old := $q$(id,workspace_id,account_id,instrument_id,side,status,opened_at,closed_at,strategy_name,setup_name,notes)$q$;
  if position(old in v)=0 then raise exception 'insert columns pattern not found'; end if;
  v := replace(v,old,$q$(id,workspace_id,account_id,instrument_id,side,status,opened_at,closed_at,strategy_name,setup_name,notes,entry_price,exit_price,quantity)$q$);
  old := $q$nullif(v_payload->>'strategy_name',''),nullif(v_payload->>'setup_name',''),nullif(v_payload->>'notes',''))$q$;
  if position(old in v)=0 then raise exception 'insert values pattern not found'; end if;
  v := replace(v,old,$q$nullif(v_payload->>'strategy_name',''),nullif(v_payload->>'setup_name',''),nullif(v_payload->>'notes',''),
           (v_payload->>'entry_price')::numeric,nullif(v_payload->>'exit_price','')::numeric,(v_payload->>'quantity')::numeric)$q$);
  -- pg_get_functiondef() normalizes whitespace around assignments, so use a
  -- whitespace-tolerant match rather than depending on source formatting.
  old := $q$notes\s*=\s*nullif\(v_payload->>'notes',''\),\s*deleted_at\s*=\s*null$q$;
  v := regexp_replace(v,old,$q$notes=nullif(v_payload->>'notes',''),
             entry_price=(v_payload->>'entry_price')::numeric,
             exit_price=nullif(v_payload->>'exit_price','')::numeric,
             quantity=(v_payload->>'quantity')::numeric,
             deleted_at=null$q$,'i');
  if v = pg_get_functiondef('public.apply_trade_sync_event(jsonb)'::regprocedure) then
    raise exception 'update assignment pattern not found';
  end if;
  execute v;
end $$;
