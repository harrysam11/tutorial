-- The public RPCs are invoker functions. Workspace RLS (including the
-- restrictive AAL2 policy) authorizes the workspace update; a private trigger
-- performs the atomic membership-role swap without granting callers execute
-- access to a SECURITY DEFINER helper.

create or replace function public.current_user_has_verified_mfa()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from auth.mfa_factors
    where user_id = (select auth.uid()) and status = 'verified'
  );
$$;
revoke all on function public.current_user_has_verified_mfa() from public, anon;
grant execute on function public.current_user_has_verified_mfa() to authenticated;

create or replace function private.apply_workspace_ownership_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  actor_role text;
  target_role text;
begin
  if new.created_by is distinct from old.created_by then
    if actor_id is null or actor_id is distinct from old.created_by then
      raise exception 'only the current workspace creator can transfer ownership' using errcode = '42501';
    end if;

    select role into actor_role
    from public.workspace_members
    where workspace_id = old.id and user_id = actor_id
    for update;
    if actor_role is distinct from 'owner' then
      raise exception 'current creator is not the workspace owner' using errcode = '42501';
    end if;

    select role into target_role
    from public.workspace_members
    where workspace_id = old.id and user_id = new.created_by
    for update;
    if target_role is null or target_role = 'owner' then
      raise exception 'new owner must be another existing non-owner member' using errcode = '22023';
    end if;

    if not exists (
      select 1 from auth.users
      where id = new.created_by and email_confirmed_at is not null
    ) then
      raise exception 'new owner must have a confirmed email address' using errcode = '22023';
    end if;

    update public.workspace_members
      set role = 'admin'
      where workspace_id = old.id and user_id = actor_id and role = 'owner';
    if not found then raise exception 'previous owner membership changed concurrently' using errcode = '40001'; end if;

    update public.workspace_members
      set role = 'owner'
      where workspace_id = old.id and user_id = new.created_by;
    if not found then raise exception 'new owner membership changed concurrently' using errcode = '40001'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.apply_workspace_ownership_transfer() from public, anon, authenticated;

drop trigger if exists workspace_ownership_transfer_guard on public.workspaces;
create trigger workspace_ownership_transfer_guard
before update of created_by on public.workspaces
for each row execute function private.apply_workspace_ownership_transfer();

create or replace function public.transfer_workspace_ownership(
  target_workspace uuid,
  new_owner_user uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
begin
  if actor_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if new_owner_user is null or new_owner_user = actor_id then
    raise exception 'choose another workspace member' using errcode = '22023';
  end if;

  update public.workspaces
    set created_by = new_owner_user
    where id = target_workspace;
  if not found then raise exception 'workspace not found or not accessible to the current owner' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;
