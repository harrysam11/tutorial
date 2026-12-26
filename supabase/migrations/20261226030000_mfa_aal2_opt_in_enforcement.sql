-- Enforce Supabase's documented opt-in MFA policy at the database layer.
-- Users without a verified factor may use aal1 or aal2. Once a factor is
-- verified, every authenticated Data API operation requires an aal2 JWT.
-- Restrictive policies compose with the existing workspace/role policies.
-- Only expose the three non-secret columns used by the policy; never grant access to TOTP secrets.
grant select (id, user_id, status) on table auth.mfa_factors to authenticated;
DO $$
DECLARE
  target_table text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'workspaces',
    'workspace_members',
    'trading_accounts',
    'instruments',
    'journal_trades',
    'trade_executions',
    'trade_tags',
    'journal_trade_tags',
    'import_batches',
    'sync_receipts'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (
        array[coalesce((select auth.jwt()->>''aal''), ''aal1'')] <@ (
          select case when count(id) > 0 then array[''aal2''] else array[''aal1'',''aal2''] end
          from auth.mfa_factors
          where (select auth.uid()) = user_id and status = ''verified''
        )
      ) WITH CHECK (
        array[coalesce((select auth.jwt()->>''aal''), ''aal1'')] <@ (
          select case when count(id) > 0 then array[''aal2''] else array[''aal1'',''aal2''] end
          from auth.mfa_factors
          where (select auth.uid()) = user_id and status = ''verified''
        )
      )',
      'mfa_aal2_opt_in_' || target_table, target_table
    );
  END LOOP;
END $$;
