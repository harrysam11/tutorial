drop policy if exists workspace_read on public.workspaces;
create policy workspace_read on public.workspaces for select to authenticated
using (
  created_by = (select auth.uid())
  or private.has_workspace_role(id, array['owner','admin','editor','analyst','viewer'])
);
