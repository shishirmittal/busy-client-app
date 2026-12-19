-- Test round 1 (20 Dec 2026): four packs with prices, follow-ups to HQ level, profile / PIN / auto-lock.

-- ---------- packs ----------
alter table packs add column if not exists tagline text;
alter table packs add column if not exists price_year numeric(10,2);
alter table packs add column if not exists listed boolean not null default false;
alter table packs add column if not exists parent text references packs(code);
alter table packs add column if not exists includes text;

insert into packs(code, name, writes_busy, blurb, sort) values
  ('barcode', 'Barcode', false, 'Print barcode labels, scan any tag to see item, stock and price', 3),
  ('billing', 'Billing', true, 'Sales orders and sales invoices from the phone into Busy, in their own series', 4)
on conflict (code) do nothing;

update packs set name = 'Essentials', tagline = 'Your Busy, on your phone', price_year = 20000, listed = true, sort = 1,
  blurb = 'Today''s sales and collections, stock with prices, customer cards with ledger and outstanding, payment follow-ups, quotations',
  includes = 'Payment follow-ups, Quotations' where code = 'base';
update packs set tagline = 'Made for saree and garment shops', price_year = 5000, listed = true, sort = 2,
  blurb = 'Every piece by brand, style and design, cost and sold status, old stock, supplier sell-through, purchase entry with tags. Scanning needs Barcode; billing from the phone needs Billing.'
  where code = 'garment';
update packs set tagline = 'Print tags, scan to find', price_year = 2500, listed = true, sort = 3 where code = 'barcode';
update packs set tagline = 'Bill from your phone', price_year = 2500, listed = true, sort = 4 where code = 'billing';
update packs set name = 'Payment follow-ups', parent = 'base', listed = false, sort = 11 where code = 'collections';
update packs set name = 'Quotations', parent = 'base', listed = false, writes_busy = false, sort = 12, blurb = 'Quotations made in the app' where code = 'sales';
update packs set listed = false, sort = 20 + sort where code not in ('base','garment','barcode','billing','collections','sales') and sort < 20;

-- a part of a pack (follow-ups, quotations) counts as on when its pack is on
create or replace function app.has_pack(p text) returns boolean language sql stable security definer set search_path = public as $$
  select app.client_live(app.client_id())
     and exists (select 1 from client_packs cp where cp.client_id = app.client_id() and cp.enabled
                 and cp.pack in (p, (select k.parent from packs k where k.code = p)))
     and exists (select 1 from users u where u.id = app.user_id() and u.client_id = app.client_id() and u.active
                 and (p = 'base' or u.role = 'owner' or exists (select 1 from pack_access pa where pa.user_id = u.id and pa.pack = p))) $$;

create or replace function public.my_packs() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k.code order by k.sort), '{}') from packs k where app.has_pack(k.code)
$$;

create or replace function app.client_has(p_client uuid, p text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from client_packs cp where cp.client_id = p_client and cp.enabled
                 and cp.pack in (p, (select k.parent from packs k where k.code = p))) $$;

create or replace function public.team_set_packs(p_user uuid, p_packs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  if not exists (select 1 from users where id = p_user and client_id = cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from pack_access where user_id = p_user;
  insert into pack_access(user_id, client_id, pack, given_by)
    select p_user, cid, x, app.user_id() from unnest(coalesce(p_packs, '{}')) x
    where x <> 'base' and app.client_has(cid, x);
  perform app.act_log('packs_changed', jsonb_build_object('user', p_user, 'packs', p_packs));
  return jsonb_build_object('ok', true);
end $$;

-- what the owner can give staff: the parts of Essentials and the add-on packs the shop has
create or replace function public.team_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  return jsonb_build_object(
    'plan', (select jsonb_build_object('name', p.name, 'renews_on', c.renews_on, 'trial_ends', c.trial_ends, 'status', c.status,
                     'user_limit', coalesce(c.user_limit, p.user_limit, 3))
             from clients c left join plans p on p.id = c.plan_id where c.id = cid),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'name', k.name,
                     'users', (select coalesce(jsonb_agg(pa.user_id), '[]') from pack_access pa where pa.client_id = cid and pa.pack = k.code))
                     order by k.sort)
             from packs k where k.code <> 'base' and (k.listed or k.parent is not null) and app.client_has(cid, k.code)), '[]'),
    'catalog', coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'name', k.name, 'tagline', k.tagline, 'blurb', k.blurb,
                     'price', k.price_year, 'on', app.client_has(cid, k.code),
                     'requested', exists (select 1 from pack_requests r where r.client_id = cid and r.pack = k.code and r.status = 'open'))
                     order by k.sort) from packs k where k.listed), '[]'),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile, 'role', u.role, 'active', u.active,
                     'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
                     'pin_asked', exists (select 1 from pin_requests r where r.user_id = u.id and r.done_at is null),
                     'packs', (select coalesce(jsonb_agg(pa.pack), '[]') from pack_access pa where pa.user_id = u.id))
                     order by u.role = 'owner' desc, u.name)
             from users u where u.client_id = cid), '[]'));
end $$;

-- owner asks for a pack from the app
create or replace function public.team_request_pack(p_pack text) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id(); nm text;
begin
  perform app.must_owner();
  if not exists (select 1 from packs where code = p_pack and listed) then return jsonb_build_object('ok', false, 'why', 'unknown_pack'); end if;
  if app.client_has(cid, p_pack) then return jsonb_build_object('ok', true, 'already', true); end if;
  select name into nm from users where id = app.user_id();
  insert into pack_requests(client_id, pack, via, by_name) values (cid, p_pack, 'app', nm) on conflict do nothing;
  perform app.ctl_log(cid, 'pack_requested', jsonb_build_object('pack', p_pack, 'by', nm, 'via', 'app'));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.team_request_pack(text) to authenticated;

-- Busy Link plan screen: only the listed packs, with tagline and price
create or replace function public.link_plan(p_client uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'client', c.name, 'status', c.status, 'trial_ends', c.trial_ends, 'renews_on', c.renews_on,
    'plan', pl.name, 'user_limit', coalesce(c.user_limit, pl.user_limit),
    'users', (select count(*) from users u where u.client_id = c.id and u.active),
    'packs', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'tagline', p.tagline, 'blurb', p.blurb, 'price', p.price_year,
        'on', app.client_has(c.id, p.code),
        'requested', exists (select 1 from pack_requests r where r.client_id = c.id and r.pack = p.code and r.status = 'open'))
        order by p.sort), '[]') from packs p where p.listed))
  from clients c left join plans pl on pl.id = c.plan_id where c.id = p_client
$$;

-- ---------- profile, PIN, auto-lock ----------
alter table users add column if not exists lock_off boolean not null default false;

create or replace function public.my_profile() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile, 'role', u.role, 'shop', c.name,
    'lock_off', u.role = 'owner' and u.lock_off,
    'company', (select b.company_name from client_busy_companies b where b.client_id = c.id order by b.created_at limit 1),
    'renews_on', c.renews_on, 'trial_ends', c.trial_ends)
  from users u join clients c on c.id = u.client_id where u.id = app.user_id()
$$;

-- owner may switch auto-lock off for himself only; staff are always locked
create or replace function public.set_my_lock(p_off boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform app.must_owner();
  update users set lock_off = coalesce(p_off, false) where id = app.user_id();
  perform app.act_log('auto_lock', jsonb_build_object('off', p_off));
  return jsonb_build_object('ok', true);
end $$;

-- change own PIN: old PIN, then a new one (same try counter as sign-in)
create or replace function public.pin_change(p_old text, p_new text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u users; p user_pins;
begin
  select * into u from users where id = app.user_id() and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
  select * into p from user_pins where user_id = u.id;
  if p.locked_until is not null and p.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'minutes', ceil(extract(epoch from p.locked_until - now()) / 60)); end if;
  if p.pin_hash is null or p.pin_hash <> crypt(coalesce(p_old, ''), p.pin_hash) then return app.pin_fail(u.id); end if;
  if p_new = p_old then return jsonb_build_object('ok', false, 'why', 'same_pin'); end if;
  if app.easy_pin(p_new, u.mobile) then return jsonb_build_object('ok', false, 'why', 'easy_pin'); end if;
  update user_pins set pin_hash = crypt(p_new, gen_salt('bf')), set_at = now(), failed_tries = 0, locked_until = null where user_id = u.id;
  perform app.act_log('pin_changed', '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.pin_change(text, text), public.set_my_lock(boolean) from public, anon;
grant execute on function public.pin_change(text, text), public.set_my_lock(boolean), public.my_profile() to authenticated;

-- ---------- follow-ups ----------
alter table followups add column if not exists handled_at timestamptz;
alter table followups add column if not exists handled_by_name text;
alter table followups add column if not exists handled_note text;

-- who follows up whom: a whole account group, or one customer (customer wins)
create table if not exists followup_owners (
  client_id uuid not null default app.client_id() references clients on delete cascade,
  company_id uuid not null references client_busy_companies on delete cascade,
  kind text not null check (kind in ('group', 'party')),
  key text not null,
  user_id uuid not null references users on delete cascade,
  set_at timestamptz not null default now(),
  primary key (company_id, kind, key)
);
alter table followup_owners enable row level security;
alter table followup_owners force row level security;
create policy fo_read on followup_owners for select using (client_id = (select app.client_id()) and (select app.has_pack('collections')));
revoke all on followup_owners from anon;
grant select on followup_owners to authenticated;

create or replace function public.fu_assign(p_company uuid, p_kind text, p_key text, p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  if not exists (select 1 from client_busy_companies where id = p_company and client_id = cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_user is null then
    delete from followup_owners where company_id = p_company and kind = p_kind and key = p_key;
  else
    if not exists (select 1 from users where id = p_user and client_id = cid and active) then raise exception 'not allowed' using errcode = '42501'; end if;
    insert into followup_owners(client_id, company_id, kind, key, user_id) values (cid, p_company, p_kind, p_key, p_user)
      on conflict (company_id, kind, key) do update set user_id = excluded.user_id, set_at = now();
  end if;
  perform app.act_log('followup_assigned', jsonb_build_object('kind', p_kind, 'key', p_key, 'user', p_user));
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.fu_assign(uuid, text, text, uuid) to authenticated;

-- One list for every follow-up screen: each customer who owes, how old the dues are, who owns them,
-- the latest follow-up, the last real contact, and what the rest rule says.
-- Rest rule (JCM HQ): after a call or visit, rest 7 days if anything is over 40 days old, else 14 days.
-- "Not picked up" and WhatsApp don't start a call rest. A promise rests the customer until its date.
create or replace function public.fu_list(p_company uuid) returns jsonb language sql stable security definer set search_path = public as $$
  with ok as (select app.has_pack('collections') and exists (select 1 from client_busy_companies b where b.id = p_company and b.client_id = app.client_id()) v),
  grp as (select distinct a.group_name from busy_accounts a where a.company_id = p_company and a.route ilike '%Sundry Debtors%'),
  d as (select x.code, x.name, x.group_name, x.mobile, x.whatsapp, x.station, x.balance, x.last_date
          from busy_dues x, ok where ok.v and x.company_id = p_company and x.balance > 0.99
           and (x.group_name in (select group_name from grp) or x.group_name = 'Sundry Debtors')),
  yr as (select fy from client_busy_companies where id = p_company),
  l as (select l.account_code, l.vch_date, l.debit,
               sum(l.debit) over (partition by l.account_code order by l.vch_date desc, l.vch_code desc rows unbounded preceding) cum
          from busy_ledger l, yr where l.company_id = p_company and l.fy = yr.fy and l.debit > 0 and l.account_code in (select code from d)),
  parts as (select d.code, l.vch_date, least(l.debit, d.balance - (l.cum - l.debit)) part
              from d join l on l.account_code = d.code where l.cum - l.debit < d.balance),
  agg as (select code, sum(part) tot, min(vch_date) oldest,
            sum(part) filter (where current_date - vch_date > 20) o20,
            sum(part) filter (where current_date - vch_date > 40) o40,
            sum(part) filter (where current_date - vch_date > 60) o60,
            sum(part) filter (where current_date - vch_date <= 30) b0,
            sum(part) filter (where current_date - vch_date between 31 and 60) b31,
            sum(part) filter (where current_date - vch_date between 61 and 90) b61
          from parts group by code),
  age as (select d.code, d.balance - coalesce(g.tot, 0) old_left, g.oldest,
            coalesce(g.o20, 0) o20, coalesce(g.o40, 0) o40, coalesce(g.o60, 0) o60, coalesce(g.b0, 0) b0, coalesce(g.b31, 0) b31, coalesce(g.b61, 0) b61
          from d left join agg g on g.code = d.code),
  f as (select * from followups where company_id = p_company and party_code in (select code from d)),
  latest as (select distinct on (party_code) * from f order by party_code, at desc),
  callc as (select distinct on (party_code) party_code, at, channel from f
             where channel in ('call','visit') and coalesce(outcome,'') not in ('no_answer','wrong_number') order by party_code, at desc),
  wac as (select party_code, max(at) at from f where channel = 'whatsapp' group by party_code),
  own as (select d.code, coalesce(op.user_id, og.user_id) uid
            from d left join followup_owners op on op.company_id = p_company and op.kind = 'party' and op.key = d.code::text
                   left join followup_owners og on og.company_id = p_company and og.kind = 'group' and og.key = d.group_name)
  select coalesce(jsonb_agg(jsonb_build_object(
      'code', d.code, 'name', d.name, 'group_name', d.group_name, 'mobile', d.mobile, 'whatsapp', d.whatsapp, 'station', d.station,
      'balance', d.balance, 'last_date', d.last_date,
      'oldest', case when a.old_left > 0.99 then null else a.oldest end, 'from_last_year', a.old_left > 0.99,
      'o20', a.o20 + greatest(a.old_left, 0), 'o40', a.o40 + greatest(a.old_left, 0), 'o60', a.o60 + greatest(a.old_left, 0),
      'buckets', jsonb_build_object('d0', a.b0, 'd31', a.b31, 'd61', a.b61, 'd91', d.balance - a.b0 - a.b31 - a.b61),
      'owner_id', o.uid, 'owner_name', (select u.name from users u where u.id = o.uid),
      'last', case when lt.id is null then null else jsonb_build_object('channel', lt.channel, 'outcome', lt.outcome, 'remarks', lt.remarks,
          'promised_amount', lt.promised_amount, 'promised_date', lt.promised_date, 'next_date', lt.next_date, 'by_name', lt.by_name, 'at', lt.at) end,
      'last_call', cc.at, 'last_call_channel', cc.channel, 'last_wa', w.at,
      'rest_days', case when a.o40 + greatest(a.old_left, 0) > 0.99 then 7 else 14 end
    ) order by d.balance desc), '[]')
  from d join age a on a.code = d.code join own o on o.code = d.code
    left join latest lt on lt.party_code = d.code left join callc cc on cc.party_code = d.code left join wac w on w.party_code = d.code
$$;
grant execute on function public.fu_list(uuid) to authenticated;

-- Remarks to act on: notes the team left (or "says paid" / "wrong number"), last 30 days
create or replace function public.fu_remarks(p_company uuid, p_box text default 'todo') returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
    select f.id, f.party_code code, a.name, a.group_name, f.channel, f.outcome, f.remarks, f.promised_amount, f.promised_date, f.next_date,
           f.by_name, f.at, f.handled_at, f.handled_by_name, f.handled_note,
           (select balance from busy_dues x where x.company_id = p_company and x.code = f.party_code) due_now
      from followups f left join busy_accounts a on a.company_id = f.company_id and a.code = f.party_code
     where app.has_pack('collections') and f.client_id = app.client_id() and f.company_id = p_company
       and f.at > now() - interval '30 days'
       and (nullif(trim(f.remarks), '') is not null or f.outcome in ('paid', 'wrong_number'))
       and (app.is_owner() or f.by_user = app.user_id())
       and case p_box when 'todo' then f.handled_at is null when 'done' then f.handled_at is not null else true end
     limit 300) x
$$;

create or replace function public.fu_handle(p_ids uuid[], p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare nm text; n int;
begin
  perform app.must_owner();
  select name into nm from users where id = app.user_id();
  update followups set handled_at = now(), handled_by_name = nm, handled_note = nullif(trim(p_note), '')
   where id = any(p_ids) and client_id = app.client_id() and handled_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;
grant execute on function public.fu_remarks(uuid, text), public.fu_handle(uuid[], text) to authenticated;

-- ---------- control panel: shop activity shows in Recent activity too ----------
create or replace function public.ctl_log_list(p_limit integer default 100, p_client uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return coalesce((select jsonb_agg(x) from (
      select * from (
        select l.at, l.by_name, l.client_id, c.name as client, l.action, l.details from control_log l left join clients c on c.id = l.client_id
         where p_client is null or l.client_id = p_client
        union all
        select a.at, u.name, a.client_id, c.name, a.action, a.details from activity_log a left join clients c on c.id = a.client_id left join users u on u.id = a.user_id
         where (p_client is null or a.client_id = p_client)
           and a.action in ('user_added', 'signed_in', 'pin_changed', 'packs_changed', 'busy_connected', 'first_copy', 'user_active', 'new_pin')
      ) y order by at desc limit least(coalesce(p_limit, 100), 500)) x), '[]');
end $$;
