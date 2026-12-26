-- Opt-in, database-backed Telegram journal summaries.
-- The cron request contains only a short-lived HMAC, never a service-role key or Telegram bot token.
create schema if not exists extensions;
create schema if not exists private;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table if not exists public.telegram_summary_schedules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  frequency text not null check (frequency in ('daily','weekly')),
  weekday smallint,
  send_time time without time zone not null,
  timezone text not null,
  enabled boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,user_id),
  check ((frequency='daily' and weekday is null) or (frequency='weekly' and weekday between 1 and 7))
);
create table if not exists public.telegram_summary_deliveries (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.telegram_summary_schedules(id) on delete cascade,
  workspace_id uuid not null,
  user_id uuid not null,
  local_run_date date not null,
  status text not null check (status in ('sending','sent','failed','unknown')),
  telegram_message_id bigint,
  error_code text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (schedule_id,local_run_date)
);
create index if not exists telegram_summary_deliveries_user_history_idx
  on public.telegram_summary_deliveries(workspace_id,user_id,created_at desc);
alter table public.telegram_summary_schedules enable row level security;
alter table public.telegram_summary_deliveries enable row level security;
revoke all on public.telegram_summary_schedules,public.telegram_summary_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.telegram_summary_schedules,public.telegram_summary_deliveries to service_role;

-- A removed Telegram connection must stop future scheduled delivery.
create or replace function private.disable_telegram_schedule_after_disconnect()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
  update public.telegram_summary_schedules
     set enabled=false,updated_at=now()
   where workspace_id=old.workspace_id and user_id=old.user_id;
  return old;
end;
$$;
revoke all on function private.disable_telegram_schedule_after_disconnect() from public,anon,authenticated;
drop trigger if exists telegram_disconnect_disables_schedule on public.telegram_connections;
create trigger telegram_disconnect_disables_schedule
after delete on public.telegram_connections
for each row execute function private.disable_telegram_schedule_after_disconnect();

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

create or replace function public.save_telegram_summary_schedule(
  p_workspace_id uuid,p_user_id uuid,p_frequency text,p_weekday smallint,
  p_send_time time,p_timezone text,p_enabled boolean
) returns public.telegram_summary_schedules
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_row public.telegram_summary_schedules;
begin
  if p_frequency not in ('daily','weekly') then raise exception 'Invalid frequency'; end if;
  if p_frequency='daily' and p_weekday is not null then raise exception 'Daily schedules cannot specify a weekday'; end if;
  if p_frequency='weekly' and (p_weekday is null or p_weekday not between 1 and 7) then raise exception 'Weekly schedules require weekday 1-7'; end if;
  if not exists(select 1 from pg_timezone_names where name=p_timezone) then raise exception 'Invalid IANA timezone'; end if;
  if not exists(select 1 from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id) then raise exception 'Workspace membership required'; end if;
  if p_enabled and not exists(select 1 from public.telegram_connections where workspace_id=p_workspace_id and user_id=p_user_id) then raise exception 'Connect Telegram before enabling a schedule'; end if;
  insert into public.telegram_summary_schedules(workspace_id,user_id,frequency,weekday,send_time,timezone,enabled)
  values(p_workspace_id,p_user_id,p_frequency,p_weekday,p_send_time,p_timezone,p_enabled)
  on conflict(workspace_id,user_id) do update set
    frequency=excluded.frequency,weekday=excluded.weekday,send_time=excluded.send_time,
    timezone=excluded.timezone,enabled=excluded.enabled,deleted_at=null,updated_at=now()
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.get_telegram_summary_schedule(p_workspace_id uuid,p_user_id uuid)
returns table(id uuid,frequency text,weekday smallint,send_time time,timezone text,enabled boolean,updated_at timestamptz)
language sql security definer set search_path=pg_catalog,public
as $get$
  select s.id,s.frequency,s.weekday,s.send_time,s.timezone,s.enabled,s.updated_at
  from public.telegram_summary_schedules s
  where s.workspace_id=p_workspace_id and s.user_id=p_user_id and s.deleted_at is null
$get$;

create or replace function public.set_telegram_summary_schedule_enabled(p_workspace_id uuid,p_user_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
  if p_enabled and not exists(select 1 from public.telegram_connections where workspace_id=p_workspace_id and user_id=p_user_id) then
    raise exception 'Connect Telegram before enabling a schedule';
  end if;
  update public.telegram_summary_schedules set enabled=p_enabled,updated_at=now()
  where workspace_id=p_workspace_id and user_id=p_user_id;
  return found;
end;
$$;

create or replace function public.delete_telegram_summary_schedule(p_workspace_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public
as $fn$
begin
  update public.telegram_summary_schedules set enabled=false,deleted_at=now(),updated_at=now()
  where workspace_id=p_workspace_id and user_id=p_user_id and deleted_at is null;
  return found;
end;
$fn$;

create or replace function public.get_telegram_summary_history(p_workspace_id uuid,p_user_id uuid,p_limit integer default 10)
returns table(id uuid,status text,error_code text,scheduled_at timestamptz,sent_at timestamptz,local_run_date date,telegram_message_id bigint)
language sql security definer set search_path=pg_catalog,public
as $$
  select d.id,d.status,d.error_code,d.scheduled_at,d.sent_at,d.local_run_date,d.telegram_message_id
  from public.telegram_summary_deliveries d
  where d.workspace_id=p_workspace_id and d.user_id=p_user_id
  order by d.created_at desc limit greatest(1,least(coalesce(p_limit,10),50))
$$;

-- HMAC secret is generated inside Postgres and never placed in pg_net's request queue.
do $$
begin
  if not exists(select 1 from vault.secrets where name='telegram_scheduler_hmac_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'telegram_scheduler_hmac_secret');
  end if;
end $$;

create table if not exists private.telegram_scheduler_nonces(
  nonce uuid primary key,
  created_at timestamptz not null default now()
);
revoke all on private.telegram_scheduler_nonces from public,anon,authenticated,service_role;

create or replace function public.verify_telegram_scheduler_request(p_timestamp bigint,p_nonce uuid,p_signature text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public,private,vault
as $$
declare v_secret text; v_expected text;
begin
  if p_timestamp is null or abs(extract(epoch from clock_timestamp())::bigint-p_timestamp)>180 then return false; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='telegram_scheduler_hmac_secret';
  if v_secret is null then return false; end if;
  v_expected:=encode(extensions.hmac(convert_to(p_timestamp::text||'.'||p_nonce::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  if p_signature is null or lower(p_signature)<>v_expected then return false; end if;
  delete from private.telegram_scheduler_nonces where created_at<now()-interval '10 minutes';
  insert into private.telegram_scheduler_nonces(nonce) values(p_nonce) on conflict do nothing;
  return found;
end;
$$;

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

create or replace function public.complete_telegram_summary_delivery(
  p_delivery_id uuid,p_status text,p_message_id bigint default null,p_error_code text default null
) returns boolean language plpgsql security definer set search_path=pg_catalog,public
as $$
begin
  if p_status not in ('sent','failed') then raise exception 'Invalid delivery status'; end if;
  update public.telegram_summary_deliveries
    set status=p_status,telegram_message_id=case when p_status='sent' then p_message_id else null end,
        error_code=case when p_status='failed' then left(coalesce(p_error_code,'delivery_failed'),64) else null end,
        sent_at=case when p_status='sent' then now() else null end
  where id=p_delivery_id and status='sending';
  return found;
end;
$$;

create or replace function private.invoke_telegram_summary_scheduler()
returns bigint language plpgsql security definer set search_path=pg_catalog,private,vault,net
as $$
declare v_url text; v_key text; v_secret text; v_ts bigint; v_nonce uuid; v_sig text; v_request bigint;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name='telegram_scheduler_project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name='telegram_scheduler_publishable_key';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='telegram_scheduler_hmac_secret';
  if v_url is null or v_key is null or v_secret is null then return null; end if;
  v_ts:=extract(epoch from clock_timestamp())::bigint;
  v_nonce:=gen_random_uuid();
  v_sig:=encode(extensions.hmac(convert_to(v_ts::text||'.'||v_nonce::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  select net.http_post(
    url:=rtrim(v_url,'/')||'/functions/v1/telegram-scheduler',
    body:=jsonb_build_object('timestamp',v_ts,'nonce',v_nonce,'signature',v_sig),
    headers:=jsonb_build_object('Content-Type','application/json','apikey',v_key),
    timeout_milliseconds:=10000
  ) into v_request;
  return v_request;
end;
$$;

revoke all on function public.save_telegram_summary_schedule(uuid,uuid,text,smallint,time,text,boolean) from public,anon,authenticated;
revoke all on function public.get_telegram_summary_schedule(uuid,uuid) from public,anon,authenticated;
revoke all on function public.set_telegram_summary_schedule_enabled(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.get_telegram_summary_history(uuid,uuid,integer) from public,anon,authenticated;
revoke all on function public.delete_telegram_summary_schedule(uuid,uuid) from public,anon,authenticated;
revoke all on function public.verify_telegram_scheduler_request(bigint,uuid,text) from public,anon,authenticated;
revoke all on function public.claim_due_telegram_summaries() from public,anon,authenticated;
revoke all on function public.complete_telegram_summary_delivery(uuid,text,bigint,text) from public,anon,authenticated;
revoke all on function private.invoke_telegram_summary_scheduler() from public,anon,authenticated,service_role;
grant execute on function public.save_telegram_summary_schedule(uuid,uuid,text,smallint,time,text,boolean) to service_role;
grant execute on function public.get_telegram_summary_schedule(uuid,uuid) to service_role;
grant execute on function public.set_telegram_summary_schedule_enabled(uuid,uuid,boolean) to service_role;
grant execute on function public.get_telegram_summary_history(uuid,uuid,integer) to service_role;
grant execute on function public.delete_telegram_summary_schedule(uuid,uuid) to service_role;
grant execute on function public.verify_telegram_scheduler_request(bigint,uuid,text) to service_role;
grant execute on function public.claim_due_telegram_summaries() to service_role;
grant execute on function public.complete_telegram_summary_delivery(uuid,text,bigint,text) to service_role;
grant usage on schema private to postgres;
grant usage on schema net to postgres;

-- Restrict direct inspection of pg_net queues/responses to database administrators.
revoke all on schema net from public,anon,authenticated;
revoke all on all tables in schema net from public,anon,authenticated;
revoke all on all sequences in schema net from public,anon,authenticated;

do $$
declare v_job bigint;
begin
  select jobid into v_job from cron.job where jobname='telegram-summary-scheduler';
  if v_job is not null then perform cron.unschedule(v_job); end if;
  perform cron.schedule('telegram-summary-scheduler','* * * * *','select private.invoke_telegram_summary_scheduler();');
end $$;
