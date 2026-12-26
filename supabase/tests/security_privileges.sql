-- Run against a disposable or staging Supabase project after migrations.
-- Fails closed if public API grants or RLS configuration drift.
do $$
declare v_count integer;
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
end;
$$;
