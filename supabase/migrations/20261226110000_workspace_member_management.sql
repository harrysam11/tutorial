-- Workspace member administration: admins may manage non-admin members;
-- only owners may grant/revoke admin, and owner memberships stay protected.
drop policy if exists members_insert on public.workspace_members;
create policy members_insert on public.workspace_members for insert to authenticated
with check (
  (user_id=(select auth.uid()) and role='owner' and exists (
    select 1 from public.workspaces w
    where w.id=workspace_id and w.created_by=(select auth.uid())
  ))
  or (
    role in ('editor','analyst','viewer')
    and private.has_workspace_role(workspace_id,array['owner','admin'])
  )
  or (
    role='admin'
    and private.has_workspace_role(workspace_id,array['owner'])
  )
);

drop policy if exists members_update on public.workspace_members;
create policy members_update on public.workspace_members for update to authenticated
using (
  private.has_workspace_role(workspace_id,array['owner'])
  or (
    role in ('editor','analyst','viewer')
    and private.has_workspace_role(workspace_id,array['admin'])
  )
)
with check (
  (
    role in ('editor','analyst','viewer')
    and private.has_workspace_role(workspace_id,array['owner','admin'])
  )
  or (
    role='admin'
    and private.has_workspace_role(workspace_id,array['owner'])
  )
);

drop policy if exists members_delete on public.workspace_members;
create policy members_delete on public.workspace_members for delete to authenticated
using (
  private.has_workspace_role(workspace_id,array['owner'])
  or (
    role in ('editor','analyst','viewer')
    and private.has_workspace_role(workspace_id,array['admin'])
  )
);
