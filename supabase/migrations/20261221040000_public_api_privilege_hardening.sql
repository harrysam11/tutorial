-- Remove anonymous Data API privileges from application tables and functions.
-- RLS remains enabled for every public application table; authenticated access
-- continues to be controlled by workspace membership policies.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- Internal trigger helpers are not application RPCs. Only the authorization
-- predicate is callable by authenticated users because RLS policies require it.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_workspace_role(uuid,text[]) to authenticated;

-- Preserve the same deny-by-default posture for objects created by migrations
-- under the migration owner in these schemas.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;
