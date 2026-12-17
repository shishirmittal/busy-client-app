-- Busy client app · foundation · 18 Dec 2026
-- Every client-room table carries client_id and is walled off by row-level security.
-- Sign-in tokens carry app_metadata.client_id and app_metadata.user_id (set only by our server).

create extension if not exists pgcrypto;
create schema if not exists app;
revoke all on schema app from public, anon;
grant usage on schema app to authenticated;

-- ---------- helpers ----------
create or replace function app.client_id() returns uuid language sql stable as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'client_id', '')::uuid $$;
create or replace function app.user_id() returns uuid language sql stable as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'user_id', '')::uuid $$;

-- ---------- Part A · control room ----------
create table public.packs (
  code text primary key,               -- base, collections, whatsapp, portal, sales, warehouse, owner_control, accounts_gst, dms, nexus, leads, stock_tools
  name text not null,
  writes_busy boolean not null default false
);
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  price_month numeric(12,2),
  user_limit int not null default 3,
  active boolean not null default true
);
create table public.plan_packs (
  plan_id uuid references public.plans on delete cascade,
  pack text references public.packs,
  primary key (plan_id, pack)
);
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text,
  gstin text,
  plan_id uuid references public.plans,
  status text not null default 'trial' check (status in ('trial','active','paused','ended')),
  trial_ends date,
  renews_on date,
  user_limit int,                      -- null = plan's limit
  created_at timestamptz not null default now()
);
create table public.client_packs (
  client_id uuid references public.clients on delete cascade,
  pack text references public.packs,
  enabled boolean not null default true,  -- only Shishir changes this
  changed_at timestamptz not null default now(),
  primary key (client_id, pack)
);
create table public.client_busy_companies (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  engine text not null check (engine in ('sqlserver','access')),
  company_code text not null,
  fy_database text,
  busy_version_seen text,
  busy_version_checked text,           -- version our writing was last checked on
  created_at timestamptz not null default now()
);
create table public.tool_installs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  key_hash text not null unique,       -- scrambled; the key itself is shown once
  pc_name text,
  last_seen timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.write_permission (
  client_id uuid primary key references public.clients on delete cascade,
  writing_on boolean not null default false,
  voucher_series jsonb not null default '{}',   -- {"quotation": "...", "sales_order": "..."}
  consent_signed_on date,
  consent_signed_by text,
  paused_reason text                   -- e.g. 'Busy updated to 21.4'
);
create table public.control_staff (
  auth_user_id uuid primary key,
  name text not null,
  active boolean not null default true
);
create table public.control_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_name text,
  client_id uuid,
  action text not null,
  details jsonb
);

-- ---------- Part B · client room: people and access ----------
create table public.users (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  auth_user_id uuid unique,
  name text not null,
  mobile text not null,
  role text not null check (role in ('owner','staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (client_id, mobile)
);
create unique index users_one_mobile on public.users (mobile) where active;
create table public.user_pins (
  user_id uuid primary key references public.users on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  pin_hash text,                       -- own PIN, scrambled; null until set
  failed_tries int not null default 0,
  locked_until timestamptz,
  set_at timestamptz
);
create table public.starting_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  pin_hash text not null,
  made_by text not null,               -- owner name, or 'control'
  expires_at timestamptz not null default now() + interval '48 hours',
  used_at timestamptz
);
create table public.pin_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  asked_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references public.users
);
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  label text,
  fingerprint_on boolean not null default false,
  last_seen timestamptz,
  signed_out_at timestamptz
);
create table public.pack_access (
  user_id uuid references public.users on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  pack text references public.packs,
  given_by uuid references public.users,
  given_at timestamptz not null default now(),
  primary key (user_id, pack)
);
create table public.client_settings (
  client_id uuid primary key references public.clients on delete cascade,
  shop_name text,
  address text,
  bank jsonb not null default '{}',
  upi_id text,
  godowns jsonb not null default '[]',
  scheme_ledgers jsonb not null default '[]',   -- DMS pack
  whatsapp_number text,
  language text not null default 'en' check (language in ('en','hi')),
  extra jsonb not null default '{}'
);
create table public.activity_log (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients on delete cascade,
  user_id uuid references public.users,
  at timestamptz not null default now(),
  action text not null,
  details jsonb
);

-- helpers that read Part A/B (security definer: they look past the wall only to answer yes/no for the caller)
create or replace function app.is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from users u where u.id = app.user_id() and u.client_id = app.client_id() and u.role = 'owner' and u.active) $$;
create or replace function app.has_pack(p text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from client_packs cp join clients c on c.id = cp.client_id
                 where cp.client_id = app.client_id() and cp.pack = p and cp.enabled and c.status in ('trial','active'))
     and (p = 'base' or exists (select 1 from pack_access pa where pa.user_id = app.user_id() and pa.pack = p))
     and exists (select 1 from users u where u.id = app.user_id() and u.client_id = app.client_id() and u.active) $$;
revoke all on function app.is_owner(), app.has_pack(text) from public, anon;
grant execute on function app.client_id(), app.user_id(), app.is_owner(), app.has_pack(text) to authenticated;

-- ---------- Part C · client room: Busy copy (written only by the client's tool, through our server) ----------
create table public.busy_accounts (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, code int not null, name text not null, group_code int, mobile text, gstin text, address text, route text, retired boolean not null default false, synced_at timestamptz not null default now(), primary key (client_id, company_id, code));
create table public.busy_groups (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, code int not null, kind text not null check (kind in ('account','item')), name text not null, parent_code int, primary key (client_id, company_id, kind, code));
create table public.busy_items (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, code int not null, name text not null, print_name text, alias text, unit text, group_code int, mrp numeric(14,2), sale_rate numeric(14,2), gst_rate numeric(5,2), retired boolean not null default false, synced_at timestamptz not null default now(), primary key (client_id, company_id, code));
create table public.busy_stock (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, item_code int not null, godown_code int not null default 0, qty numeric(14,3) not null default 0, synced_at timestamptz not null default now(), primary key (client_id, company_id, item_code, godown_code));
create table public.busy_vouchers (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, fy text not null, vch_code int not null, vch_type int not null, series text, vch_no text not null, vch_date date not null, party_code int, amount numeric(14,2), made_by text, billing jsonb, synced_at timestamptz not null default now(), primary key (client_id, company_id, fy, vch_code));
create table public.busy_voucher_lines (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, fy text not null, vch_code int not null, line_no int not null, item_code int, qty numeric(14,3), unit text, rate numeric(14,4), discount_pct numeric(7,3), amount numeric(14,2), primary key (client_id, company_id, fy, vch_code, line_no));
create table public.busy_ledger (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, fy text not null, vch_code int not null, line_no int not null, account_code int not null, vch_date date not null, vch_type int, vch_no text, debit numeric(14,2) not null default 0, credit numeric(14,2) not null default 0, primary key (client_id, company_id, fy, vch_code, line_no));
create table public.busy_openings (client_id uuid not null references public.clients on delete cascade, company_id uuid not null references public.client_busy_companies on delete cascade, fy text not null, account_code int not null, balance numeric(14,2) not null, read_at timestamptz not null default now(), primary key (client_id, company_id, fy, account_code));
create table public.sync_runs (id bigint generated always as identity primary key, client_id uuid not null references public.clients on delete cascade, install_id uuid references public.tool_installs, started_at timestamptz not null default now(), finished_at timestamptz, ok boolean, rows_in int, error text);

-- ---------- Part C · app work ----------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  company_id uuid references public.client_busy_companies,
  kind text not null check (kind in ('quotation','sales_order')),
  party_code int,
  party_name text not null,
  doc_date date not null default current_date,
  app_no text,
  status text not null default 'draft' check (status in ('draft','queued','in_busy','failed','cancelled')),
  busy_vch_no text,
  made_by uuid references public.users,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.document_lines (
  document_id uuid references public.documents on delete cascade,
  client_id uuid not null references public.clients on delete cascade,
  line_no int not null,
  item_code int,
  item_name text not null,
  qty numeric(14,3) not null check (qty > 0),
  rate numeric(14,4) not null check (rate > 0),
  rate_from_busy numeric(14,4),
  discount_pct numeric(7,3) not null default 0,
  primary key (document_id, line_no)
);
create table public.busy_write_queue (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients on delete cascade,
  document_id uuid references public.documents,
  payload jsonb not null,
  status text not null default 'queued' check (status in ('queued','sending','done','failed','held')),
  queued_at timestamptz not null default now(),
  tries int not null default 0
);
create table public.busy_write_log (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients on delete cascade,
  queue_id bigint references public.busy_write_queue,
  user_id uuid references public.users,
  at timestamptz not null default now(),
  sent jsonb not null,
  busy_vch_code int,
  busy_vch_no text,
  result text not null
);
create table public.followups (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients on delete cascade, party_code int not null, channel text not null, outcome text, remarks text, promised_amount numeric(14,2), promised_date date, next_date date, by_user uuid references public.users, at timestamptz not null default now());
create table public.tasks (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients on delete cascade, title text not null, assigned_to uuid references public.users, due_on date, status text not null default 'open', made_by uuid references public.users, created_at timestamptz not null default now());
create table public.alerts (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients on delete cascade, kind text not null, vch_no text, details jsonb, status text not null default 'new', answer text, created_at timestamptz not null default now());
create table public.whatsapp_messages (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients on delete cascade, direction text not null check (direction in ('in','out')), number text not null, body text, kind text, at timestamptz not null default now());

-- ---------- the wall ----------
do $$
declare t text;
begin
  -- every table: RLS on, nothing for anon
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- reads that any signed-in member of the client may do (own client only)
do $$
declare t text;
begin
  foreach t in array array['busy_accounts','busy_groups','busy_items','busy_stock','busy_vouchers','busy_voucher_lines','busy_ledger','busy_openings','client_settings','client_packs'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy own_client_read on public.%I for select to authenticated using (client_id = app.client_id() and app.has_pack(''base''))', t);
  end loop;
end $$;

grant select on public.packs, public.plans to authenticated;
create policy read_all on public.packs for select to authenticated using (true);
create policy read_all on public.plans for select to authenticated using (true);
grant select on public.clients to authenticated;
create policy own_client on public.clients for select to authenticated using (id = app.client_id());

-- people
grant select on public.users, public.pack_access, public.pin_requests, public.devices to authenticated;
create policy own_client on public.users for select to authenticated using (client_id = app.client_id());
create policy own_or_owner on public.pack_access for select to authenticated using (client_id = app.client_id() and (user_id = app.user_id() or app.is_owner()));
create policy owner_reads on public.pin_requests for select to authenticated using (client_id = app.client_id() and app.is_owner());
create policy own_or_owner on public.devices for select to authenticated using (client_id = app.client_id() and (user_id = app.user_id() or app.is_owner()));
grant update on public.client_settings to authenticated;
create policy owner_edits on public.client_settings for update to authenticated using (client_id = app.client_id() and app.is_owner()) with check (client_id = app.client_id());
grant select on public.activity_log, public.sync_runs, public.busy_write_log to authenticated;
create policy owner_reads on public.activity_log for select to authenticated using (client_id = app.client_id() and app.is_owner());
create policy owner_reads on public.sync_runs for select to authenticated using (client_id = app.client_id() and app.is_owner());
create policy owner_reads on public.busy_write_log for select to authenticated using (client_id = app.client_id() and app.is_owner());
-- user_pins, starting_pins, tool_installs, write_permission, client_busy_companies, control_*, plan_packs, busy_write_queue:
-- no policy at all = only our server (service key) touches them.

-- pack work
grant select, insert, update on public.documents, public.document_lines to authenticated;
create policy sales_pack on public.documents for all to authenticated using (client_id = app.client_id() and app.has_pack('sales')) with check (client_id = app.client_id() and app.has_pack('sales') and status in ('draft','cancelled'));
create policy sales_pack on public.document_lines for all to authenticated using (client_id = app.client_id() and app.has_pack('sales')) with check (client_id = app.client_id() and app.has_pack('sales'));
grant select, insert on public.followups to authenticated;
create policy collections_pack on public.followups for all to authenticated using (client_id = app.client_id() and app.has_pack('collections')) with check (client_id = app.client_id() and app.has_pack('collections') and by_user = app.user_id());
grant select, insert, update on public.tasks to authenticated;
create policy base_pack on public.tasks for all to authenticated using (client_id = app.client_id() and app.has_pack('base')) with check (client_id = app.client_id() and app.has_pack('base'));
grant select, update on public.alerts to authenticated;
create policy owner_control_pack on public.alerts for all to authenticated using (client_id = app.client_id() and app.has_pack('owner_control')) with check (client_id = app.client_id());
grant select on public.whatsapp_messages to authenticated;
create policy whatsapp_pack on public.whatsapp_messages for select to authenticated using (client_id = app.client_id() and app.has_pack('whatsapp'));

-- indexes for the wall and lookups
create index on public.users (client_id);
create index on public.busy_vouchers (client_id, party_code, vch_date);
create index on public.busy_ledger (client_id, account_code, vch_date);
create index on public.documents (client_id, kind, created_at desc);
create index on public.followups (client_id, party_code, at desc);
create index on public.tasks (client_id, assigned_to, status);
create index on public.alerts (client_id, status, created_at desc);
create index on public.whatsapp_messages (client_id, number, at desc);
create index on public.pack_access (client_id, pack);
create index on public.activity_log (client_id, at desc);

-- the pack list
insert into public.packs (code, name, writes_busy) values
 ('base','Base',false),('collections','Collections',false),('whatsapp','WhatsApp',false),('portal','Customer portal',false),
 ('sales','Sales on phone',true),('warehouse','Warehouse and dispatch',false),('owner_control','Owner control',false),
 ('accounts_gst','Accounts and GST',true),('dms','DMS management',true),('nexus','Assistant',false),('leads','Leads',false),('stock_tools','Stock tools',false);

-- 0002 (applied as helpers_search_path)
alter function app.client_id() set search_path = '';
alter function app.user_id() set search_path = '';
