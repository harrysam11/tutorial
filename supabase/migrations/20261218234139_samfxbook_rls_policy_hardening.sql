-- Reconstructed RLS and workspace authorization from the live Supabase catalog.
-- Applies to the baseline schema in 20261218234128.

create or replace function private.has_workspace_role(target_workspace uuid, allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
 select (select auth.uid()) is not null and exists (
  select 1 from public.workspace_members m
  where m.workspace_id=target_workspace
    and m.user_id=(select auth.uid())
    and m.role=any(allowed_roles)
 );
$$;
revoke all on function private.has_workspace_role(uuid,text[]) from public, anon;
grant execute on function private.has_workspace_role(uuid,text[]) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.trading_accounts enable row level security;
alter table public.instruments enable row level security;
alter table public.journal_trades enable row level security;
alter table public.trade_executions enable row level security;
alter table public.trade_tags enable row level security;
alter table public.journal_trade_tags enable row level security;
alter table public.import_batches enable row level security;
alter table public.sync_receipts enable row level security;

create policy workspace_create on public.workspaces for insert to authenticated
 with check (created_by=(select auth.uid()));
create policy workspace_read on public.workspaces for select to authenticated
 using (private.has_workspace_role(id,array['owner','admin','editor','analyst','viewer']));
create policy workspace_update on public.workspaces for update to authenticated
 using (private.has_workspace_role(id,array['owner','admin']))
 with check (private.has_workspace_role(id,array['owner','admin']));

create policy members_read on public.workspace_members for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy members_insert on public.workspace_members for insert to authenticated
 with check (
  ((user_id=(select auth.uid()) and role='owner' and exists (
    select 1 from public.workspaces w where w.id=workspace_id and w.created_by=(select auth.uid())
  )))
  or (role<>'owner' and private.has_workspace_role(workspace_id,array['owner','admin']))
 );
create policy members_update on public.workspace_members for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner']))
 with check (private.has_workspace_role(workspace_id,array['owner']));
create policy members_delete on public.workspace_members for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner']) and role<>'owner');

create policy accounts_select on public.trading_accounts for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy accounts_insert on public.trading_accounts for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy accounts_update on public.trading_accounts for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy accounts_delete on public.trading_accounts for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin']));

create policy instruments_select on public.instruments for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy instruments_insert on public.instruments for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy instruments_update on public.instruments for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy instruments_delete on public.instruments for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin']));

create policy trades_select on public.journal_trades for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy trades_insert on public.journal_trades for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy trades_update on public.journal_trades for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy trades_delete on public.journal_trades for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin']));

create policy executions_select on public.trade_executions for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy executions_insert on public.trade_executions for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));

create policy tags_select on public.trade_tags for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy tags_insert on public.trade_tags for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy tags_update on public.trade_tags for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy tags_delete on public.trade_tags for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin']));

create policy trade_tags_select on public.journal_trade_tags for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy trade_tags_insert on public.journal_trade_tags for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']));
create policy trade_tags_delete on public.journal_trade_tags for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']));

create policy imports_select on public.import_batches for select to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor','analyst','viewer']));
create policy imports_insert on public.import_batches for insert to authenticated
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']) and created_by=(select auth.uid()));
create policy imports_update on public.import_batches for update to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin','editor']))
 with check (private.has_workspace_role(workspace_id,array['owner','admin','editor']) and created_by=(select auth.uid()));
create policy imports_delete on public.import_batches for delete to authenticated
 using (private.has_workspace_role(workspace_id,array['owner','admin']));

create or replace function public.create_personal_workspace(workspace_name text default 'My Workspace')
returns uuid language plpgsql set search_path = ''
as $$
declare uid uuid := (select auth.uid()); wid uuid;
begin
 if uid is null then raise exception 'authentication required' using errcode='28000'; end if;
 if length(trim(coalesce(workspace_name,''))) not between 1 and 100 then raise exception 'invalid workspace name'; end if;
 insert into public.workspaces(name,created_by) values(trim(workspace_name),uid) returning id into wid;
 insert into public.workspace_members(workspace_id,user_id,role) values(wid,uid,'owner');
 return wid;
end;
$$;
revoke all on function public.create_personal_workspace(text) from public, anon;
grant execute on function public.create_personal_workspace(text) to authenticated;
