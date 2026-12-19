-- Reconstructed baseline for SamFXBook's live schema.
-- Recovered from the active Supabase catalog on 2026-12-19.
-- This is a reproducible schema baseline, not a byte-for-byte recovery of the
-- original SQL text. Existing project migration history already records this
-- version, so this file is for fresh project bootstraps.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','analyst','viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id,user_id)
);

create table if not exists public.trading_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  broker_label text,
  account_type text not null default 'manual' check (account_type in ('manual','demo','live','funded')),
  base_currency char(3) not null check (base_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id)
);

create table if not exists public.instruments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  symbol text not null check (length(trim(symbol)) between 1 and 32),
  asset_class text not null check (asset_class in ('forex','metal','equity','future','option','crypto','index','other')),
  quote_currency char(3) not null check (quote_currency ~ '^[A-Z]{3}$'),
  calculation_adapter text not null,
  specification jsonb not null default '{}'::jsonb check (jsonb_typeof(specification)='object'),
  specification_version integer not null default 1 check (specification_version>0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,symbol)
);

create table if not exists public.journal_trades (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  instrument_id uuid not null,
  side text not null check (side in ('long','short')),
  status text not null check (status in ('open','closed','cancelled')),
  opened_at timestamptz not null,
  closed_at timestamptz,
  strategy_name text,
  setup_name text,
  notes text,
  version bigint not null default 1 check (version>0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint journal_trades_check check (closed_at is null or closed_at>=opened_at),
  unique (workspace_id,id),
  constraint journal_trades_workspace_id_account_id_fkey
    foreign key (workspace_id,account_id) references public.trading_accounts(workspace_id,id),
  constraint journal_trades_workspace_id_instrument_id_fkey
    foreign key (workspace_id,instrument_id) references public.instruments(workspace_id,id)
);

create table if not exists public.trade_executions (
  id text primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  trade_id text not null,
  action text not null check (action in ('open','close','adjustment')),
  occurred_at timestamptz not null,
  quantity numeric(38,18) not null check (quantity>0),
  price numeric(38,18) not null check (price>0),
  fee_amount numeric(38,18) not null default 0 check (fee_amount>=0),
  fee_currency char(3) not null check (fee_currency ~ '^[A-Z]{3}$'),
  fee_to_account_rate numeric(38,18) not null default 1 check (fee_to_account_rate>0),
  source text not null default 'manual' check (source in ('manual','csv_import','broker_read_only')),
  external_execution_id text,
  source_record_hash text,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  constraint trade_executions_workspace_id_trade_id_fkey
    foreign key (workspace_id,trade_id) references public.journal_trades(workspace_id,id) on delete restrict
);

create table if not exists public.trade_tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 50),
  color text,
  created_at timestamptz not null default now(),
  unique (workspace_id,id),
  unique (workspace_id,name)
);

create table if not exists public.journal_trade_tags (
  workspace_id uuid not null,
  trade_id text not null,
  tag_id uuid not null,
  primary key (workspace_id,trade_id,tag_id),
  constraint journal_trade_tags_workspace_id_trade_id_fkey
    foreign key (workspace_id,trade_id) references public.journal_trades(workspace_id,id) on delete cascade,
  constraint journal_trade_tags_workspace_id_tag_id_fkey
    foreign key (workspace_id,tag_id) references public.trade_tags(workspace_id,id) on delete cascade
);

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  source_name text not null,
  file_hash text not null,
  status text not null default 'pending' check (status in ('pending','validated','committed','failed')),
  row_count integer not null default 0 check (row_count>=0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  committed_at timestamptz,
  unique (workspace_id,id),
  constraint import_batches_workspace_id_account_id_fkey
    foreign key (workspace_id,account_id) references public.trading_accounts(workspace_id,id)
);

create table if not exists public.sync_receipts (
  event_id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  outcome text not null check (outcome in ('accepted','conflict','rejected')),
  response jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists workspace_members_user_idx on public.workspace_members(user_id,workspace_id);
create index if not exists accounts_workspace_idx on public.trading_accounts(workspace_id);
create index if not exists instruments_workspace_idx on public.instruments(workspace_id);
create index if not exists trades_workspace_account_idx on public.journal_trades(workspace_id,account_id);
create index if not exists trades_workspace_updated_idx on public.journal_trades(workspace_id,updated_at desc);
create index if not exists executions_trade_time_idx on public.trade_executions(workspace_id,trade_id,occurred_at);
create unique index if not exists trade_execution_external_id_uq on public.trade_executions(workspace_id,external_execution_id) where external_execution_id is not null;
create index if not exists imports_workspace_idx on public.import_batches(workspace_id,created_at desc);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at=now(); return new; end $$;

create or replace function private.bump_trade_version()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at=now(); new.version=old.version+1; return new; end $$;

drop trigger if exists workspaces_updated_at on public.workspaces;
create trigger workspaces_updated_at before update on public.workspaces
for each row execute function private.set_updated_at();
drop trigger if exists accounts_updated_at on public.trading_accounts;
create trigger accounts_updated_at before update on public.trading_accounts
for each row execute function private.set_updated_at();
drop trigger if exists instruments_updated_at on public.instruments;
create trigger instruments_updated_at before update on public.instruments
for each row execute function private.set_updated_at();
drop trigger if exists trades_version on public.journal_trades;
create trigger trades_version before update on public.journal_trades
for each row execute function private.bump_trade_version();

grant usage on schema public to anon, authenticated;
grant all privileges on table
  public.workspaces, public.workspace_members, public.trading_accounts, public.instruments,
  public.journal_trades, public.trade_executions, public.trade_tags, public.journal_trade_tags,
  public.import_batches, public.sync_receipts
to anon, authenticated;
