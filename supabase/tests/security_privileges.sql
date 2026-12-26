-- Run against a disposable or staging Supabase project after migrations.
-- Fails closed if public API grants or RLS configuration drift.
do $security$
declare v_count integer; v_ts bigint; v_nonce uuid; v_secret text; v_signature text;
begin
  select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;
  if v_count <> 0 then raise exception 'Security check failed: % public tables have RLS disabled', v_count; end if;

  select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r'
    and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('anon',c.oid,'insert')
      or has_table_privilege('anon',c.oid,'update') or has_table_privilege('anon',c.oid,'delete'));
  if v_count <> 0 then raise exception 'Security check failed: % public tables grant anonymous data access', v_count; end if;

  select count(*) into v_count from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='S'
    and (has_sequence_privilege('anon',c.oid,'usage') or has_sequence_privilege('anon',c.oid,'select')
      or has_sequence_privilege('anon',c.oid,'update'));
  if v_count <> 0 then raise exception 'Security check failed: % public sequences grant anonymous access', v_count; end if;

  select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and has_function_privilege('anon',p.oid,'execute');
  if v_count <> 0 then raise exception 'Security check failed: % public functions are executable by anon', v_count; end if;

  select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and p.proname <> 'has_workspace_role'
    and has_function_privilege('authenticated',p.oid,'execute');
  if v_count <> 0 then raise exception 'Security check failed: % private helper functions are executable by authenticated', v_count; end if;

  select count(*) into v_count from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='private' and has_function_privilege('anon',p.oid,'execute');
  if v_count <> 0 then raise exception 'Security check failed: % private helper functions are executable by anon', v_count; end if;

  if not has_function_privilege('authenticated','private.has_workspace_role(uuid,text[])','execute') then
    raise exception 'Security check failed: authenticated role cannot evaluate workspace membership policies';
  end if;
  if has_function_privilege('anon','private.has_workspace_role(uuid,text[])','execute') then
    raise exception 'Security check failed: anon can execute workspace membership predicate';
  end if;

  if not has_table_privilege('authenticated','public.instruments','select')
     or not has_table_privilege('authenticated','public.instruments','update') then
    raise exception 'Security check failed: authenticated role cannot read/update workspace instrument profiles';
  end if;
  if has_table_privilege('anon','public.instruments','select')
     or has_table_privilege('anon','public.instruments','update') then
    raise exception 'Security check failed: anon has instrument profile access';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='instruments'
      and policyname='instruments_select' and cmd='SELECT'
      and 'authenticated'=any(roles) and qual is not null
  ) then
    raise exception 'Security check failed: instruments SELECT membership policy is missing';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='instruments'
      and policyname='instruments_update' and cmd='UPDATE'
      and 'authenticated'=any(roles) and qual is not null and with_check is not null
  ) then
    raise exception 'Security check failed: instruments UPDATE policy must have USING and WITH CHECK';
  end if;

  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='telegram_connections' and c.relrowsecurity
  ) then
    raise exception 'Security check failed: Telegram credential metadata table must have RLS enabled';
  end if;
  if has_table_privilege('authenticated','public.telegram_connections','select')
     or has_table_privilege('authenticated','public.telegram_connections','insert')
     or has_table_privilege('authenticated','public.telegram_connections','update')
     or has_table_privilege('authenticated','public.telegram_connections','delete')
     or has_table_privilege('anon','public.telegram_connections','select') then
    raise exception 'Security check failed: client roles must not access Telegram credential metadata';
  end if;
  if not has_table_privilege('service_role','public.telegram_connections','select')
     or not has_table_privilege('service_role','public.telegram_connections','insert')
     or not has_table_privilege('service_role','public.telegram_connections','update')
     or not has_table_privilege('service_role','public.telegram_connections','delete') then
    raise exception 'Security check failed: service role requires server-only Telegram metadata access';
  end if;
  if has_function_privilege('authenticated','public.get_telegram_connection(uuid,uuid)','execute')
     or has_function_privilege('anon','public.get_telegram_connection(uuid,uuid)','execute')
     or has_function_privilege('authenticated','public.save_telegram_connection(uuid,uuid,text,text)','execute')
     or has_function_privilege('anon','public.save_telegram_connection(uuid,uuid,text,text)','execute')
     or has_function_privilege('authenticated','public.delete_telegram_connection(uuid,uuid)','execute')
     or has_function_privilege('anon','public.delete_telegram_connection(uuid,uuid)','execute') then
    raise exception 'Security check failed: client roles must not execute Telegram Vault RPCs';
  end if;
  if not has_function_privilege('service_role','public.get_telegram_connection(uuid,uuid)','execute')
     or not has_function_privilege('service_role','public.save_telegram_connection(uuid,uuid,text,text)','execute')
     or not has_function_privilege('service_role','public.delete_telegram_connection(uuid,uuid)','execute') then
    raise exception 'Security check failed: service role must execute Telegram Vault RPCs';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='telegram_summary_schedules' and c.relrowsecurity
  ) or not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='telegram_summary_deliveries' and c.relrowsecurity
  ) then
    raise exception 'Security check failed: scheduled Telegram tables must have RLS enabled';
  end if;
  if has_table_privilege('anon','public.telegram_summary_schedules','select')
     or has_table_privilege('authenticated','public.telegram_summary_schedules','select')
     or has_table_privilege('anon','public.telegram_summary_deliveries','select')
     or has_table_privilege('authenticated','public.telegram_summary_deliveries','select') then
    raise exception 'Security check failed: client roles must not directly read Telegram schedule or delivery tables';
  end if;
  if not has_table_privilege('service_role','public.telegram_summary_schedules','select')
     or not has_table_privilege('service_role','public.telegram_summary_schedules','insert')
     or not has_table_privilege('service_role','public.telegram_summary_deliveries','select')
     or not has_table_privilege('service_role','public.telegram_summary_deliveries','insert') then
    raise exception 'Security check failed: service role requires server-only schedule and delivery access';
  end if;
  if has_function_privilege('anon','public.claim_due_telegram_summaries()','execute')
     or has_function_privilege('authenticated','public.claim_due_telegram_summaries()','execute')
     or has_function_privilege('anon','public.verify_telegram_scheduler_request(bigint,uuid,text)','execute')
     or has_function_privilege('authenticated','public.verify_telegram_scheduler_request(bigint,uuid,text)','execute')
     or has_function_privilege('anon','public.complete_telegram_summary_delivery(uuid,text,bigint,text)','execute')
     or has_function_privilege('authenticated','public.complete_telegram_summary_delivery(uuid,text,bigint,text)','execute')
     or has_function_privilege('anon','public.delete_telegram_summary_schedule(uuid,uuid)','execute')
     or has_function_privilege('authenticated','public.delete_telegram_summary_schedule(uuid,uuid)','execute') then
    raise exception 'Security check failed: scheduler worker RPCs must be service-role only';
  end if;
  if not has_function_privilege('service_role','public.claim_due_telegram_summaries()','execute')
     or not has_function_privilege('service_role','public.verify_telegram_scheduler_request(bigint,uuid,text)','execute')
     or not has_function_privilege('service_role','public.complete_telegram_summary_delivery(uuid,text,bigint,text)','execute')
     or not has_function_privilege('service_role','public.delete_telegram_summary_schedule(uuid,uuid)','execute') then
    raise exception 'Security check failed: service role cannot execute scheduler worker RPCs';
  end if;
  if not exists(select 1 from pg_extension where extname='pg_cron')
     or not exists(select 1 from pg_extension where extname='pg_net') then
    raise exception 'Scheduler extensions are not installed';
  end if;
  if not exists(select 1 from cron.job where jobname='telegram-summary-scheduler') then
    raise exception 'Telegram summary cron job is missing';
  end if;
  if not exists(
    select 1 from pg_trigger
    where tgname='workspace_membership_delete_disables_telegram_schedule'
      and tgrelid='public.workspace_members'::regclass and not tgisinternal
  ) then
    raise exception 'Workspace membership removal must disable scheduled Telegram delivery';
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name='telegram_scheduler_hmac_secret';
  v_ts:=extract(epoch from clock_timestamp())::bigint;
  v_nonce:=gen_random_uuid();
  v_signature:=encode(extensions.hmac(convert_to(v_ts::text||'.'||v_nonce::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  if public.verify_telegram_scheduler_request(v_ts,v_nonce,v_signature) is distinct from true then
    raise exception 'Scheduler HMAC verification failed';
  end if;
  if public.verify_telegram_scheduler_request(v_ts,v_nonce,v_signature) is distinct from false then
    raise exception 'Scheduler accepted a replayed nonce';
  end if;
end;
$security$;
