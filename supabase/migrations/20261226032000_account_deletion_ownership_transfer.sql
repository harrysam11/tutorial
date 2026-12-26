-- Preserve import audit rows when a user deletes their account.
alter table public.import_batches alter column created_by drop not null;
alter table public.import_batches drop constraint if exists import_batches_created_by_fkey;
alter table public.import_batches
  add constraint import_batches_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

-- Return only whether the current user has a verified MFA factor; no factor
-- identifiers or TOTP secrets are exposed through this helper.
create or replace function private.current_user_has_verified_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.mfa_factors
    where user_id = (select auth.uid()) and status = 'verified'
  );
$$;
revoke all on function private.current_user_has_verified_mfa() from public, anon;
grant execute on function private.current_user_has_verified_mfa() to authenticated;

create or replace function public.current_user_has_verified_mfa()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select private.current_user_has_verified_mfa();
$$;
revoke all on function public.current_user_has_verified_mfa() from public, anon;
grant execute on function public.current_user_has_verified_mfa() to authenticated;

-- Ownership transfer is atomic. The previous owner becomes an admin; the
-- confirmed existing member becomes the sole owner and workspace creator.
create or replace function private.transfer_workspace_ownership(
  target_workspace uuid,
  new_owner_user uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  current_creator uuid;
  actor_role text;
  target_role text;
begin
  if uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  if private.current_user_has_verified_mfa()
     and coalesce((select auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' then
    raise exception 'second-factor verification required' using errcode = '42501';
  end if;

  select created_by into current_creator
  from public.workspaces where id = target_workspace for update;
  if not found then raise exception 'workspace not found' using errcode = 'P0002'; end if;
  if current_creator <> uid then raise exception 'only the workspace creator can transfer ownership' using errcode = '42501'; end if;
  if new_owner_user is null or new_owner_user = uid then raise exception 'choose another workspace member' using errcode = '22023'; end if;

  select role into actor_role
  from public.workspace_members
  where workspace_id = target_workspace and user_id = uid
  for update;
  if actor_role is distinct from 'owner' then raise exception 'current creator is not the workspace owner' using errcode = '42501'; end if;

  select role into target_role
  from public.workspace_members
  where workspace_id = target_workspace and user_id = new_owner_user
  for update;
  if target_role is null then raise exception 'new owner must already be a workspace member' using errcode = '22023'; end if;

  if not exists (
    select 1 from auth.users
    where id = new_owner_user and email_confirmed_at is not null
  ) then
    raise exception 'new owner must have a confirmed email address' using errcode = '22023';
  end if;

  update public.workspace_members
    set role = 'admin'
    where workspace_id = target_workspace and user_id = uid;
  update public.workspace_members
    set role = 'owner'
    where workspace_id = target_workspace and user_id = new_owner_user;
  update public.workspaces
    set created_by = new_owner_user
    where id = target_workspace;
end;
$$;
revoke all on function private.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function private.transfer_workspace_ownership(uuid, uuid) to authenticated;

create or replace function public.transfer_workspace_ownership(
  target_workspace uuid,
  new_owner_user uuid
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.transfer_workspace_ownership(target_workspace, new_owner_user);
$$;
revoke all on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;
