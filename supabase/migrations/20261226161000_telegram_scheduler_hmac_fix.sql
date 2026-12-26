-- Ensure the cron dispatcher uses the pgcrypto extension schema and bytea key.
create or replace function private.invoke_telegram_summary_scheduler()
returns bigint language plpgsql security definer set search_path=pg_catalog,private,vault,net
as $$
declare v_url text; v_key text; v_secret text; v_ts bigint; v_nonce uuid; v_sig text; v_request bigint;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name='telegram_scheduler_project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name='telegram_scheduler_publishable_key';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='telegram_scheduler_hmac_secret';
  if v_url is null or v_key is null or v_secret is null then return null; end if;
  v_ts:=extract(epoch from clock_timestamp())::bigint;
  v_nonce:=gen_random_uuid();
  v_sig:=encode(extensions.hmac(convert_to(v_ts::text||'.'||v_nonce::text,'UTF8'),convert_to(v_secret,'UTF8'),'sha256'),'hex');
  select net.http_post(
    url:=rtrim(v_url,'/')||'/functions/v1/telegram-scheduler',
    body:=jsonb_build_object('timestamp',v_ts,'nonce',v_nonce,'signature',v_sig),
    headers:=jsonb_build_object('Content-Type','application/json','apikey',v_key),
    timeout_milliseconds:=10000
  ) into v_request;
  return v_request;
end;
$$;
