-- 0008: what the Busy Link window needs — owner signs in on the PC (no key to copy), sees the plan, requests packs.

-- one line about each pack, shown on the plan screen
alter table packs add column if not exists blurb text;
alter table packs add column if not exists sort int;
update packs p set blurb = v.b, sort = v.s from (values
  ('base', 'Customers, ledgers, dues and stock; staff sign-in', 1),
  ('collections', 'Payment follow-ups, promises and reminders', 2),
  ('sales', 'Quotations and sales orders from the phone', 3),
  ('owner_control', 'Red alerts and the daily summary', 4),
  ('whatsapp', 'Your own WhatsApp number, automatic messages', 5),
  ('portal', 'Customers see their invoices and ledger online', 6),
  ('warehouse', 'Pick, check and dispatch with labels', 7),
  ('accounts_gst', 'GSTR-2A check and supplier payments', 8),
  ('leads', 'Site leads, architects and electricians', 9),
  ('stock_tools', 'Reorder planning and price updates', 10),
  ('nexus', 'Ask questions about your Busy in plain words', 11),
  ('dms', 'Scheme ledgers and distributor billing', 12)) v(c, b, s) where p.code = v.c;

-- packs a shop asks for (from Busy Link or the phone); Shishir sees them in the control panel
create table if not exists pack_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients on delete cascade,
  pack text not null references packs,
  via text not null default 'busy_link',
  by_name text,
  status text not null default 'open' check (status in ('open', 'done', 'declined')),
  requested_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists pack_requests_one_open on pack_requests (client_id, pack) where status = 'open';
alter table pack_requests enable row level security;   -- no policies: only the functions below reach it

-- the owner, signed in on the shop's computer, links that computer (a key made for it, never shown)
create or replace function public.link_pc(p_pc text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k text; new_id uuid; cid uuid := app.client_id(); who text;
begin
  if cid is null or not app.is_owner() then return jsonb_build_object('ok', false, 'why', 'owner_only'); end if;
  if not app.client_live(cid) then return jsonb_build_object('ok', false, 'why', 'shop_paused'); end if;
  select u.name into who from users u where u.id = app.user_id();
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '' order by i)
    into k from (select gen_random_bytes(20) b) x, generate_series(0, 19) i;
  k := 'BL-' || substr(k, 1, 5) || '-' || substr(k, 6, 5) || '-' || substr(k, 11, 5) || '-' || substr(k, 16, 5);
  insert into tool_installs(client_id, key_hash, pc_name, made_by) values (cid, encode(digest(k, 'sha256'), 'hex'), nullif(trim(p_pc), ''), 'Owner ' || coalesce(who, ''))
    returning tool_installs.id into new_id;
  perform app.ctl_log(cid, 'tool_key_made', jsonb_build_object('pc', p_pc, 'by', 'owner on Busy Link'));
  return jsonb_build_object('ok', true, 'key', k, 'id', new_id, 'name', who);
end $$;
revoke all on function public.link_pc(text) from public, anon;
grant execute on function public.link_pc(text) to authenticated;

-- plan for the shop behind a key (called only by the busy-link function with the service key)
create or replace function public.link_plan(p_client uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'client', c.name, 'status', c.status, 'trial_ends', c.trial_ends, 'renews_on', c.renews_on,
    'plan', pl.name, 'user_limit', coalesce(c.user_limit, pl.user_limit),
    'users', (select count(*) from users u where u.client_id = c.id and u.active),
    'packs', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'blurb', p.blurb,
        'on', exists (select 1 from client_packs cp where cp.client_id = c.id and cp.pack = p.code and cp.enabled),
        'requested', exists (select 1 from pack_requests r where r.client_id = c.id and r.pack = p.code and r.status = 'open'))
        order by p.sort nulls last, p.name), '[]') from packs p))
  from clients c left join plans pl on pl.id = c.plan_id where c.id = p_client
$$;
create or replace function public.link_request_pack(p_client uuid, p_pack text, p_by text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from packs where code = p_pack) then return jsonb_build_object('ok', false, 'why', 'unknown_pack'); end if;
  if exists (select 1 from client_packs where client_id = p_client and pack = p_pack and enabled) then return jsonb_build_object('ok', true, 'already', true); end if;
  insert into pack_requests(client_id, pack, by_name) values (p_client, p_pack, nullif(trim(p_by), '')) on conflict do nothing;
  perform app.ctl_log(p_client, 'pack_requested', jsonb_build_object('pack', p_pack, 'by', p_by));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.link_plan(uuid), public.link_request_pack(uuid, text, text) from public, anon, authenticated;

-- control panel: open requests and closing them
create or replace function public.ctl_pack_requests() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'client_id', r.client_id, 'client', c.name, 'pack', r.pack, 'pack_name', p.name,
    'by', r.by_name, 'via', r.via, 'at', r.requested_at) order by r.requested_at), '[]')
    from pack_requests r join clients c on c.id = r.client_id join packs p on p.code = r.pack where r.status = 'open');
end $$;
create or replace function public.ctl_close_pack_request(p_id uuid, p_status text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r pack_requests;
begin
  perform app.must_control();
  if p_status not in ('done', 'declined') then return jsonb_build_object('ok', false, 'why', 'bad_status'); end if;
  update pack_requests set status = p_status, closed_at = now() where id = p_id and status = 'open' returning * into r;
  if r.id is null then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  perform app.ctl_log(r.client_id, 'pack_request_' || p_status, jsonb_build_object('pack', r.pack));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ctl_pack_requests(), public.ctl_close_pack_request(uuid, text) from public, anon;
grant execute on function public.ctl_pack_requests(), public.ctl_close_pack_request(uuid, text) to authenticated;
