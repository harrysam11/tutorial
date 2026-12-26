-- Disposable two-user workspace isolation and sync integrity integration test.
-- Run only against a freshly migrated local/staging database. All fixtures roll back.
begin;

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('a1000000-0000-4000-8000-000000000001','authenticated','authenticated','samfx-a@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb,now(),now()),
 ('b1000000-0000-4000-8000-000000000002','authenticated','authenticated','samfx-b@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb,now(),now()),
 ('c1000000-0000-4000-8000-000000000003','authenticated','authenticated','samfx-c@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb,now(),now()),
 ('d1000000-0000-4000-8000-000000000004','authenticated','authenticated','samfx-d@example.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb,now(),now());

insert into public.workspaces(id,name,created_by) values
 ('a2000000-0000-4000-8000-000000000001','Workspace A','a1000000-0000-4000-8000-000000000001'),
 ('b2000000-0000-4000-8000-000000000002','Workspace B','b1000000-0000-4000-8000-000000000002');
insert into public.workspace_members(workspace_id,user_id,role) values
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','owner'),
 ('b2000000-0000-4000-8000-000000000002','b1000000-0000-4000-8000-000000000002','owner'),
 ('a2000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000003','viewer'),
 ('a2000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000004','admin');

insert into public.trading_accounts(id,workspace_id,name,base_currency) values
 ('a3000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','Account A','USD'),
 ('b3000000-0000-4000-8000-000000000002','b2000000-0000-4000-8000-000000000002','Account B','USD');
insert into public.instruments(id,workspace_id,symbol,asset_class,quote_currency,calculation_adapter) values
 ('a4000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','EURUSD','forex','USD','manual'),
 ('b4000000-0000-4000-8000-000000000002','b2000000-0000-4000-8000-000000000002','GBPUSD','forex','USD','manual');

insert into public.import_batches(id,workspace_id,account_id,source_name,file_hash,created_by) values
 ('a6000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001',
  'a3000000-0000-4000-8000-000000000001','CI import fixture','fixture-hash',
  'a1000000-0000-4000-8000-000000000001');

-- User B owns only workspace B: workspace A must be invisible.
set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
do $block$
begin
 if (select count(*) from public.workspaces where id='a2000000-0000-4000-8000-000000000001')<>0 then
  raise exception 'Isolation failure: user B can read workspace A';
 end if;
 if (select count(*) from public.workspaces where id='b2000000-0000-4000-8000-000000000002')<>1 then
  raise exception 'Isolation failure: user B cannot read own workspace';
 end if;
 if (select count(*) from public.trading_accounts where id='a3000000-0000-4000-8000-000000000001')<>0 then
  raise exception 'Isolation failure: user B can read workspace A account';
 end if;
end $block$;

-- User C is a viewer in workspace A: reads are allowed, writes and sync are denied.
select set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000003',true);
do $block$
begin
 if (select count(*) from public.instruments where id='a4000000-0000-4000-8000-000000000001')<>1 then
  raise exception 'Role failure: viewer cannot read workspace instrument';
 end if;
 begin
  insert into public.trading_accounts(workspace_id,name,base_currency)
  values('a2000000-0000-4000-8000-000000000001','Viewer must not create','USD');
  raise exception 'Role failure: viewer unexpectedly inserted account';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.apply_trade_sync_event(jsonb_build_object(
   'event_id','c5000000-0000-4000-8000-000000000001',
   'workspace_id','a2000000-0000-4000-8000-000000000001',
   'entity_id','viewer-forbidden-trade','operation','upsert','expected_version',0,
   'payload',jsonb_build_object('account_id','a3000000-0000-4000-8000-000000000001',
    'instrument_id','a4000000-0000-4000-8000-000000000001','side','long','status','open',
    'opened_at','2026-12-24T00:00:00Z')));
  raise exception 'Role failure: viewer unexpectedly synced trade';
 exception when insufficient_privilege then null;
 end;
end $block$;

-- Workspace admins can manage non-admin members, but cannot change owners
-- or grant/revoke admin. Only the owner can change admin membership.
select set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000004',true);
do $block$
declare affected integer;
begin
 update public.workspace_members set role='analyst'
 where workspace_id='a2000000-0000-4000-8000-000000000001'
   and user_id='c1000000-0000-4000-8000-000000000003';
 if not exists (select 1 from public.workspace_members
   where workspace_id='a2000000-0000-4000-8000-000000000001'
   and user_id='c1000000-0000-4000-8000-000000000003' and role='analyst') then
  raise exception 'Role failure: admin could not update a non-admin member';
 end if;
 update public.workspace_members set role='viewer'
 where workspace_id='a2000000-0000-4000-8000-000000000001'
   and user_id='a1000000-0000-4000-8000-000000000001';
 get diagnostics affected = row_count;
 if affected <> 0 then raise exception 'Role failure: admin changed owner membership'; end if;
 begin
  update public.workspace_members set role='admin'
  where workspace_id='a2000000-0000-4000-8000-000000000001'
    and user_id='c1000000-0000-4000-8000-000000000003';
  raise exception 'Role failure: admin unexpectedly granted admin role';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.transfer_workspace_ownership(
   'a2000000-0000-4000-8000-000000000001',
   'c1000000-0000-4000-8000-000000000003'
  );
  raise exception 'Role failure: admin unexpectedly transferred workspace ownership';
 exception when insufficient_privilege then null;
 end;
end $block$;

-- User A can sync within A, cannot reference B's account/instrument, and receives
-- deterministic idempotent acknowledgements plus optimistic concurrency conflicts.
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
-- A user must be able to create and read their own workspace before/while
-- the initial owner membership is inserted; other users must not see it.
do $block$
declare created_workspace_id uuid;
begin
 created_workspace_id := public.create_personal_workspace('Creator visibility regression');
 if created_workspace_id is null then
  raise exception 'Workspace creation failure: RPC returned no workspace ID';
 end if;
 if (select count(*) from public.workspaces where id=created_workspace_id)<>1 then
  raise exception 'Workspace creation failure: creator cannot read the new workspace';
 end if;
 if not exists (
  select 1 from public.workspace_members
  where workspace_id=created_workspace_id
    and user_id='a1000000-0000-4000-8000-000000000001'
    and role='owner'
 ) then
  raise exception 'Workspace creation failure: owner membership was not created';
 end if;
end $block$;

select set_config('request.jwt.claim.sub','b1000000-0000-4000-8000-000000000002',true);
do $block$
begin
 if (select count(*) from public.workspaces where name='Creator visibility regression')<>0 then
  raise exception 'Isolation failure: another user can read a creator-only workspace';
 end if;
end $block$;
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);

do $block$
declare first_result jsonb; retry_result jsonb; conflict_result jsonb;
begin
 first_result:=public.apply_trade_sync_event(jsonb_build_object(
  'event_id','a5000000-0000-4000-8000-000000000001',
  'workspace_id','a2000000-0000-4000-8000-000000000001',
  'entity_id','integration-trade-a','operation','upsert','expected_version',0,
  'payload',jsonb_build_object('account_id','a3000000-0000-4000-8000-000000000001',
   'instrument_id','a4000000-0000-4000-8000-000000000001','side','long','status','open',
   'opened_at','2026-12-24T00:00:00Z','review_metadata',jsonb_build_object('setup','CI fixture'))));
 if first_result->>'status'<>'accepted' or (first_result->>'version')::int<>1 then
  raise exception 'Sync failure: initial event was not accepted at version 1: %',first_result;
 end if;
 retry_result:=public.apply_trade_sync_event(jsonb_build_object(
  'event_id','a5000000-0000-4000-8000-000000000001',
  'workspace_id','a2000000-0000-4000-8000-000000000001',
  'entity_id','integration-trade-a','operation','upsert','expected_version',0,
  'payload',jsonb_build_object('account_id','a3000000-0000-4000-8000-000000000001',
   'instrument_id','a4000000-0000-4000-8000-000000000001','side','long','status','open',
   'opened_at','2026-12-24T00:00:00Z','review_metadata',jsonb_build_object('setup','CI fixture'))));
 if retry_result<>first_result then raise exception 'Idempotency failure: retry response changed'; end if;
 conflict_result:=public.apply_trade_sync_event(jsonb_build_object(
  'event_id','a5000000-0000-4000-8000-000000000002',
  'workspace_id','a2000000-0000-4000-8000-000000000001',
  'entity_id','integration-trade-a','operation','upsert','expected_version',0,
  'payload',jsonb_build_object('account_id','a3000000-0000-4000-8000-000000000001',
   'instrument_id','a4000000-0000-4000-8000-000000000001','side','long','status','open',
   'opened_at','2026-12-24T00:00:00Z')));
 if conflict_result->>'status'<>'conflict' or (conflict_result->>'server_version')::int<>1 then
  raise exception 'Concurrency failure: stale event did not conflict: %',conflict_result;
 end if;
 begin
  perform public.apply_trade_sync_event(jsonb_build_object(
   'event_id','a5000000-0000-4000-8000-000000000003',
   'workspace_id','a2000000-0000-4000-8000-000000000001',
   'entity_id','cross-workspace-spoof','operation','upsert','expected_version',0,
   'payload',jsonb_build_object('account_id','b3000000-0000-4000-8000-000000000002',
    'instrument_id','b4000000-0000-4000-8000-000000000002','side','long','status','open',
    'opened_at','2026-12-24T00:00:00Z')));
  raise exception 'Isolation failure: cross-workspace account/instrument accepted';
 exception when foreign_key_violation then null;
 end;
 if (select count(*) from public.journal_trades where id='integration-trade-a' and workspace_id='a2000000-0000-4000-8000-000000000001')<>1 then
  raise exception 'Sync failure: expected trade row missing';
 end if;
end $block$;

-- Transfer ownership to a confirmed existing member before deleting the old owner.
do $block$
begin
 perform public.transfer_workspace_ownership(
  'a2000000-0000-4000-8000-000000000001',
  'd1000000-0000-4000-8000-000000000004'
 );
 if (select created_by from public.workspaces where id='a2000000-0000-4000-8000-000000000001')
    <> 'd1000000-0000-4000-8000-000000000004'::uuid then
  raise exception 'Ownership transfer failure: workspace creator was not updated';
 end if;
 if not exists (select 1 from public.workspace_members
  where workspace_id='a2000000-0000-4000-8000-000000000001'
    and user_id='d1000000-0000-4000-8000-000000000004' and role='owner') then
  raise exception 'Ownership transfer failure: new owner membership missing';
 end if;
 if not exists (select 1 from public.workspace_members
  where workspace_id='a2000000-0000-4000-8000-000000000001'
    and user_id='a1000000-0000-4000-8000-000000000001' and role='admin') then
  raise exception 'Ownership transfer failure: previous owner was not demoted to admin';
 end if;
end $block$;

reset role;
delete from public.workspaces where name='Creator visibility regression';
delete from auth.users where id='a1000000-0000-4000-8000-000000000001';
do $block$
begin
 if not exists (select 1 from public.import_batches
  where id='a6000000-0000-4000-8000-000000000001' and created_by is null) then
  raise exception 'Account deletion failure: import audit row was not preserved with null creator';
 end if;
 if exists (select 1 from public.workspace_members
  where user_id='a1000000-0000-4000-8000-000000000001') then
  raise exception 'Account deletion failure: workspace memberships were not removed';
 end if;
end $block$;
rollback;
