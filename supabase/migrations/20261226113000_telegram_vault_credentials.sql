create extension if not exists supabase_vault with schema vault;

create table if not exists public.telegram_connections (
  workspace_id uuid not null,
  user_id uuid not null,
  vault_secret_id uuid not null,
  chat_id text not null check (chat_id ~ '^-?[0-9]{5,20}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  constraint telegram_connections_member_fkey
    foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id)
    on delete cascade
);

alter table public.telegram_connections enable row level security;
revoke all on table public.telegram_connections from public, anon, authenticated;
grant all on table public.telegram_connections to service_role;

create or replace function public.save_telegram_connection(
  p_workspace_id uuid,
  p_user_id uuid,
  p_bot_token text,
  p_chat_id text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new_secret_id uuid;
  v_old_secret_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_user_id is null
     or p_bot_token is null or p_bot_token !~ '^\d{5,15}:[A-Za-z0-9_-]{20,}$'
     or p_chat_id is null or p_chat_id !~ '^-?\d{5,20}$' then
    raise exception 'invalid Telegram credential input' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = p_workspace_id and wm.user_id = p_user_id
  ) then
    raise exception 'workspace membership required' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_user_id::text, 0));

  select tc.vault_secret_id into v_old_secret_id
  from public.telegram_connections tc
  where tc.workspace_id = p_workspace_id and tc.user_id = p_user_id;

  v_new_secret_id := vault.create_secret(
    p_bot_token,
    null,
    'SamFXBook Telegram bot token; workspace-scoped user credential'
  );

  insert into public.telegram_connections (
    workspace_id, user_id, vault_secret_id, chat_id, created_at, updated_at
  ) values (
    p_workspace_id, p_user_id, v_new_secret_id, p_chat_id, now(), now()
  )
  on conflict (workspace_id, user_id) do update
    set vault_secret_id = excluded.vault_secret_id,
        chat_id = excluded.chat_id,
        updated_at = now();

  if v_old_secret_id is not null then
    delete from vault.secrets where id = v_old_secret_id;
  end if;
  return true;
end;
$$;

create or replace function public.get_telegram_connection(
  p_workspace_id uuid,
  p_user_id uuid
) returns table(bot_token text, chat_id text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
    select ds.decrypted_secret, tc.chat_id
    from public.telegram_connections tc
    join vault.decrypted_secrets ds on ds.id = tc.vault_secret_id
    where tc.workspace_id = p_workspace_id and tc.user_id = p_user_id;
end;
$$;

create or replace function public.get_telegram_connection_status(
  p_workspace_id uuid,
  p_user_id uuid
) returns table(connected boolean, chat_id text, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  return query
    select true, tc.chat_id, tc.updated_at
    from public.telegram_connections tc
    where tc.workspace_id = p_workspace_id and tc.user_id = p_user_id;
  if not found then
    return query select false, null::text, null::timestamptz;
  end if;
end;
$$;

create or replace function public.delete_telegram_connection(
  p_workspace_id uuid,
  p_user_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_workspace_id::text || ':' || p_user_id::text, 0));
  delete from public.telegram_connections tc
  where tc.workspace_id = p_workspace_id and tc.user_id = p_user_id
  returning tc.vault_secret_id into v_secret_id;
  if v_secret_id is null then return false; end if;
  delete from vault.secrets where id = v_secret_id;
  return true;
end;
$$;

create or replace function private.delete_telegram_vault_secret_on_connection_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $cleanup$
begin
  delete from vault.secrets where id = old.vault_secret_id;
  return old;
end;
$cleanup$;

revoke all on function private.delete_telegram_vault_secret_on_connection_delete() from public, anon, authenticated;
drop trigger if exists telegram_connection_secret_cleanup on public.telegram_connections;
create trigger telegram_connection_secret_cleanup
before delete on public.telegram_connections
for each row execute function private.delete_telegram_vault_secret_on_connection_delete();

revoke all on function public.save_telegram_connection(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.get_telegram_connection(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_telegram_connection_status(uuid, uuid) from public, anon, authenticated;
revoke all on function public.delete_telegram_connection(uuid, uuid) from public, anon, authenticated;
grant execute on function public.save_telegram_connection(uuid, uuid, text, text) to service_role;
grant execute on function public.get_telegram_connection(uuid, uuid) to service_role;
grant execute on function public.get_telegram_connection_status(uuid, uuid) to service_role;
grant execute on function public.delete_telegram_connection(uuid, uuid) to service_role;
