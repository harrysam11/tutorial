-- REVIEW DRAFT ONLY. Not applied to any Supabase project.
-- Review against the recovered project's actual migrations before use.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table if not exists public.workspaces (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.workspace_members (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','editor','viewer')),
 created_at timestamptz not null default now(),
 primary key(workspace_id,user_id)
);
create table if not exists public.trading_accounts (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 base_currency char(3) not null check(base_currency ~ '^[A-Z]{3}$'),
 timezone text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create table if not exists public.journal_trades (
 id text primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 account_id uuid,
 symbol text not null check(length(trim(symbol)) between 1 and 32),
 side text not null check(side in ('Long','Short')),
 entry_price numeric not null check(entry_price > 0),
 exit_price numeric check(exit_price is null or exit_price > 0),
 quantity numeric not null check(quantity > 0),
 created_at timestamptz not null,
 updated_at timestamptz not null default now(),
 version bigint not null default 1 check(version > 0),
 deleted_at timestamptz,
 unique(workspace_id,id),
 foreign key(workspace_id,account_id) references public.trading_accounts(workspace_id,id)
);
create table if not exists public.sync_receipts (
 event_id uuid primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 entity_id text not null,
 operation text not null check(operation in ('trade.upsert','trade.delete')),
 applied_version bigint,
 outcome text not null check(outcome in ('accepted','conflict','rejected')),
 response jsonb not null,
 created_at timestamptz not null default now()
);

-- Non-exposed helper avoids recursive RLS when membership policies query membership.
create or replace function private.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = ''
as $$
 select (select auth.uid()) is not null and exists(
  select 1 from public.workspace_members wm
  where wm.workspace_id=target_workspace
    and wm.user_id=(select auth.uid())
    and wm.role=any(allowed_roles)
 );
$$;
revoke all on function private.has_workspace_role(uuid,text[]) from public;
revoke all on function private.has_workspace_role(uuid,text[]) from anon;
grant execute on function private.has_workspace_role(uuid,text[]) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.trading_accounts enable row level security;
alter table public.journal_trades enable row level security;
alter table public.sync_receipts enable row level security;

create policy workspace_read_member_or_creator on public.workspaces
 for select to authenticated using(
  created_by=(select auth.uid())
  or private.has_workspace_role(id,array['owner','admin','editor','viewer'])
);
create policy workspace_create_self on public.workspaces
 for insert to authenticated with check(created_by=(select auth.uid()));
create policy workspace_update_admin on public.workspaces
 for update to authenticated
 using(private.has_workspace_role(id,array['owner','admin']))
 with check(private.has_workspace_role(id,array['owner','admin']));

create policy workspace_members_read_roster on public.workspace_members
 for select to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin','editor','viewer']));
create policy workspace_members_add on public.workspace_members
 for insert to authenticated with check(
  (user_id=(select auth.uid()) and role='owner' and exists(
    select 1 from public.workspaces w where w.id=workspace_id and w.created_by=(select auth.uid())
  ))
  or (role<>'owner' and private.has_workspace_role(workspace_id,array['owner','admin']))
);
create policy workspace_members_change_role on public.workspace_members
 for update to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin']))
 with check(
  private.has_workspace_role(workspace_id,array['owner'])
  or (role<>'owner' and private.has_workspace_role(workspace_id,array['admin']))
);
create policy workspace_members_remove on public.workspace_members
 for delete to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin']));

create policy accounts_read_member on public.trading_accounts
 for select to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin','editor','viewer']));
create policy accounts_insert_editor on public.trading_accounts
 for insert to authenticated
 with check(private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy accounts_update_editor on public.trading_accounts
 for update to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check(private.has_workspace_role(workspace_id,array['owner','admin','editor']));

create policy trades_read_member on public.journal_trades
 for select to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin','editor','viewer']));
create policy trades_insert_editor on public.journal_trades
 for insert to authenticated
 with check(private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy trades_update_editor on public.journal_trades
 for update to authenticated
 using(private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check(private.has_workspace_role(workspace_id,array['owner','admin','editor']));

grant select,insert,update on public.workspaces to authenticated;
grant select,insert,update,delete on public.workspace_members to authenticated;
grant select,insert,update on public.trading_accounts to authenticated;
grant select,insert,update on public.journal_trades to authenticated;
revoke all on public.sync_receipts from anon,authenticated;

create index if not exists workspace_members_user_workspace_idx on public.workspace_members(user_id,workspace_id);
create index if not exists trading_accounts_workspace_idx on public.trading_accounts(workspace_id);
create index if not exists journal_trades_workspace_updated_idx on public.journal_trades(workspace_id,updated_at);
create index if not exists journal_trades_workspace_account_idx on public.journal_trades(workspace_id,account_id);
