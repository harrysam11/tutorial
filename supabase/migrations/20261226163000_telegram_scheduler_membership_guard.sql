-- Disable delivery when a workspace member is removed, and re-check membership at claim time.
create or replace function private.disable_telegram_schedule_after_membership_delete()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $membership$
begin
  update public.telegram_summary_schedules
     set enabled=false,updated_at=now()
   where workspace_id=old.workspace_id and user_id=old.user_id;
  return old;
end;
$membership$;
revoke all on function private.disable_telegram_schedule_after_membership_delete() from public,anon,authenticated;
drop trigger if exists workspace_membership_delete_disables_telegram_schedule on public.workspace_members;
create trigger workspace_membership_delete_disables_telegram_schedule
after delete on public.workspace_members
for each row execute function private.disable_telegram_schedule_after_membership_delete();

create or replace function public.claim_due_telegram_summaries()
returns table(delivery_id uuid,bot_token text,chat_id text,total_trades bigint,closed_trades bigint,wins bigint,losses bigint,breakeven bigint,open_trades bigint)
language plpgsql security definer set search_path=pg_catalog,public,private,vault
as $$
declare s record; v_date date; v_local_time time; v_delivery uuid; v_token text;
begin
  -- A worker crash after a send is ambiguous. Mark stale in-flight records unknown;
  -- do not retry them automatically, which could create duplicate Telegram messages.
  update public.telegram_summary_deliveries
     set status='unknown',error_code='worker_timeout'
   where status='sending' and created_at<now()-interval '10 minutes';

  for s in
    select sc.*,tc.vault_secret_id,tc.chat_id
    from public.telegram_summary_schedules sc
    join public.workspace_members wm on wm.workspace_id=sc.workspace_id and wm.user_id=sc.user_id
    join public.telegram_connections tc on tc.workspace_id=sc.workspace_id and tc.user_id=sc.user_id
    where sc.enabled=true
      and sc.deleted_at is null
      and (now() at time zone sc.timezone)::time >= sc.send_time
      and (sc.frequency='daily' or extract(isodow from (now() at time zone sc.timezone)::date)::int=sc.weekday)
  loop
    v_date:=(now() at time zone s.timezone)::date;
    insert into public.telegram_summary_deliveries(schedule_id,workspace_id,user_id,local_run_date,status)
    values(s.id,s.workspace_id,s.user_id,v_date,'sending')
    on conflict(schedule_id,local_run_date) do nothing
    returning id into v_delivery;
    if v_delivery is null then continue; end if;

    select decrypted_secret into v_token from vault.decrypted_secrets where id=s.vault_secret_id;
    if v_token is null then
      update public.telegram_summary_deliveries set status='failed',error_code='credential_unavailable' where id=v_delivery;
      v_delivery:=null; continue;
    end if;

    return query
    select v_delivery,v_token,s.chat_id,
      count(*)::bigint,
      count(*) filter(where jt.closed_at is not null)::bigint,
      count(*) filter(where jt.closed_at is not null and
        ((upper(jt.side)='LONG' and jt.exit_price>jt.entry_price) or (upper(jt.side)='SHORT' and jt.exit_price<jt.entry_price)))::bigint,
      count(*) filter(where jt.closed_at is not null and jt.entry_price is not null and jt.exit_price is not null
        and ((upper(jt.side)='LONG' and jt.exit_price<jt.entry_price) or (upper(jt.side)='SHORT' and jt.exit_price>jt.entry_price)))::bigint,
      count(*) filter(where jt.closed_at is not null and jt.entry_price is not null and jt.exit_price=jt.entry_price)::bigint,
      count(*) filter(where jt.closed_at is null)::bigint
    from public.journal_trades jt
    where jt.workspace_id=s.workspace_id and jt.deleted_at is null;
    v_delivery:=null;
  end loop;
end;
$$;
