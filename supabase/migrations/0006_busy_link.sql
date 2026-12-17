-- Busy Link (Windows tool) — 18 Dec 2026, overnight build.
-- One connection key per office PC (tool_installs). The tool only ever talks to the edge function busy-link,
-- which checks the key and writes rows for THAT client only. Keys are stored scrambled (sha256), shown once.

alter table public.client_busy_companies add column if not exists company_name text;
alter table public.client_busy_companies add column if not exists fy text;           -- '2026-27'
alter table public.client_busy_companies add column if not exists install_id uuid references public.tool_installs;
alter table public.client_busy_companies add column if not exists last_sync timestamptz;
create unique index if not exists client_busy_companies_one on public.client_busy_companies (client_id, engine, company_code);
alter table public.tool_installs add column if not exists tool_version text;
alter table public.tool_installs add column if not exists made_by text;
alter table public.tool_installs add column if not exists last_error text;
alter table public.sync_runs add column if not exists company_id uuid references public.client_busy_companies on delete cascade;
alter table public.sync_runs add column if not exists details jsonb;
create index if not exists sync_runs_client on public.sync_runs (client_id, started_at desc);
-- account kind from its group path (receivable etc.) is worked out in the app; keep the group path handy
alter table public.busy_accounts add column if not exists group_name text;
alter table public.busy_accounts add column if not exists whatsapp text;
alter table public.busy_accounts add column if not exists station text;
alter table public.busy_items add column if not exists hsn text;
alter table public.busy_items add column if not exists purchase_rate numeric(14,2);
alter table public.busy_vouchers add column if not exists cancelled boolean not null default false;
alter table public.busy_voucher_lines add column if not exists tax_amount numeric(14,2);
create index if not exists busy_items_name on public.busy_items (client_id, name);
create index if not exists busy_accounts_name on public.busy_accounts (client_id, name);
create index if not exists busy_voucher_lines_item on public.busy_voucher_lines (client_id, item_code);

-- ---------- control panel: make / cancel a key ----------
create or replace function public.ctl_make_tool_key(p_client uuid, p_pc text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k text; who text; id uuid;
begin
  perform app.must_control();
  -- 20 letters/digits in 4 groups, no look-alike characters (0/O, 1/I)
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '' order by i)
    into k from (select gen_random_bytes(20) b) x, generate_series(0, 19) i;
  k := 'BL-' || substr(k, 1, 5) || '-' || substr(k, 6, 5) || '-' || substr(k, 11, 5) || '-' || substr(k, 16, 5);
  select name into who from control_staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1;
  insert into tool_installs(client_id, key_hash, pc_name, made_by) values (p_client, encode(digest(k, 'sha256'), 'hex'), nullif(trim(p_pc), ''), who) returning tool_installs.id into id;
  perform app.ctl_log(p_client, 'tool_key_made', jsonb_build_object('pc', p_pc));
  return jsonb_build_object('ok', true, 'key', k, 'id', id);
end $$;

create or replace function public.ctl_cancel_tool(p_install uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare t tool_installs;
begin
  perform app.must_control();
  update tool_installs set cancelled_at = now() where id = p_install and cancelled_at is null returning * into t;
  if t.id is null then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  perform app.ctl_log(t.client_id, 'tool_key_cancelled', jsonb_build_object('pc', t.pc_name));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ctl_busy_link(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return jsonb_build_object(
    'installs', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'pc', t.pc_name, 'made', t.created_at, 'made_by', t.made_by, 'last_seen', t.last_seen,
                 'version', t.tool_version, 'error', t.last_error, 'cancelled', t.cancelled_at) order by t.created_at desc) from tool_installs t where t.client_id = p_client), '[]'),
    'companies', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.company_name, 'code', b.company_code, 'engine', b.engine, 'fy', b.fy,
                 'version', b.busy_version_seen, 'last_sync', b.last_sync,
                 'accounts', (select count(*) from busy_accounts a where a.company_id = b.id),
                 'items', (select count(*) from busy_items i where i.company_id = b.id),
                 'vouchers', (select count(*) from busy_vouchers v where v.company_id = b.id)) order by b.created_at) from client_busy_companies b where b.client_id = p_client), '[]'),
    'runs', coalesce((select jsonb_agg(x) from (select r.started_at, r.finished_at, r.ok, r.rows_in, r.error, r.details from sync_runs r
                 where r.client_id = p_client order by r.started_at desc limit 12) x), '[]'));
end $$;

revoke all on function public.ctl_make_tool_key(uuid,text), public.ctl_cancel_tool(uuid), public.ctl_busy_link(uuid) from public, anon;
grant execute on function public.ctl_make_tool_key(uuid,text), public.ctl_cancel_tool(uuid), public.ctl_busy_link(uuid) to authenticated;

-- ---------- the tool's door (called only by the edge function with the service key) ----------
create or replace function public.link_check_key(p_key text, p_pc text, p_version text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t tool_installs; c clients;
begin
  select * into t from tool_installs where key_hash = encode(digest(upper(trim(p_key)), 'sha256'), 'hex');
  if t.id is null then return jsonb_build_object('ok', false, 'why', 'unknown_key'); end if;
  if t.cancelled_at is not null then return jsonb_build_object('ok', false, 'why', 'key_cancelled'); end if;
  select * into c from clients where id = t.client_id;
  if c.status in ('paused', 'ended') then return jsonb_build_object('ok', false, 'why', 'shop_paused'); end if;
  update tool_installs set last_seen = now(), pc_name = coalesce(nullif(trim(p_pc), ''), pc_name), tool_version = coalesce(p_version, tool_version) where id = t.id;
  return jsonb_build_object('ok', true, 'install_id', t.id, 'client_id', t.client_id, 'client', c.name);
end $$;
revoke all on function public.link_check_key(text,text,text) from public, anon, authenticated;

-- ---------- what the app reads: dues per party, with ageing (security invoker: the wall applies) ----------
-- Busy keeps Dr as negative in Folio1 openings and the tool already turns every ledger row into debit/credit,
-- so: balance = opening (+ = they owe us) + debits − credits for the company's newest year.
create or replace view public.busy_dues with (security_invoker = true) as
with yr as (
  select b.id as company_id, b.client_id, b.fy from client_busy_companies b
), mv as (
  select l.company_id, l.account_code, sum(l.debit) dr, sum(l.credit) cr, max(l.vch_date) last_date
    from busy_ledger l join yr on yr.company_id = l.company_id and yr.fy = l.fy group by l.company_id, l.account_code
)
select a.client_id, a.company_id, a.code, a.name, a.group_code, a.group_name, a.mobile, a.whatsapp, a.station,
       coalesce(o.balance, 0) as opening, coalesce(mv.dr, 0) as debits, coalesce(mv.cr, 0) as credits,
       round(coalesce(o.balance, 0) + coalesce(mv.dr, 0) - coalesce(mv.cr, 0), 2) as balance, mv.last_date
  from busy_accounts a
  join yr on yr.company_id = a.company_id
  left join busy_openings o on o.company_id = a.company_id and o.account_code = a.code and o.fy = yr.fy
  left join mv on mv.company_id = a.company_id and mv.account_code = a.code
 where not a.retired;
grant select on public.busy_dues to authenticated;

-- Ageing of what a party owes: the newest debits are taken as unpaid first (same rule as JCM HQ).
create or replace function public.party_ageing(p_company uuid, p_code int) returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare bal numeric; left_ numeric; r record; b jsonb := jsonb_build_object('d0', 0, 'd31', 0, 'd61', 0, 'd91', 0); oldest date; age int; part numeric;
begin
  select balance into bal from busy_dues where company_id = p_company and code = p_code;
  if bal is null or bal <= 0 then return jsonb_build_object('balance', coalesce(bal, 0), 'buckets', b, 'oldest', null); end if;
  left_ := bal;
  for r in select vch_date, debit from busy_ledger where company_id = p_company and account_code = p_code and debit > 0 order by vch_date desc, vch_code desc loop
    exit when left_ <= 0;
    part := least(left_, r.debit); left_ := left_ - part; age := current_date - r.vch_date; oldest := r.vch_date;
    b := jsonb_set(b, array[case when age <= 30 then 'd0' when age <= 60 then 'd31' when age <= 90 then 'd61' else 'd91' end],
                   to_jsonb(((b ->> case when age <= 30 then 'd0' when age <= 60 then 'd31' when age <= 90 then 'd61' else 'd91' end)::numeric + part)));
  end loop;
  if left_ > 0 then b := jsonb_set(b, '{d91}', to_jsonb((b ->> 'd91')::numeric + left_)); oldest := null; end if;  -- from before this year
  return jsonb_build_object('balance', bal, 'buckets', b, 'oldest', oldest, 'from_last_year', left_ > 0);
end $$;
grant execute on function public.party_ageing(uuid, int) to authenticated;

-- Ledger with running balance for one party (security invoker).
create or replace function public.party_ledger(p_company uuid, p_code int, p_from date default null, p_to date default null) returns jsonb language sql stable security invoker set search_path = public as $$
  with yr as (select fy from client_busy_companies where id = p_company),
  op as (select coalesce((select balance from busy_openings o, yr where o.company_id = p_company and o.account_code = p_code and o.fy = yr.fy), 0) as v),
  rows_ as (
    select l.vch_date, l.vch_type, l.vch_no, l.debit, l.credit, l.vch_code, l.line_no
      from busy_ledger l, yr where l.company_id = p_company and l.account_code = p_code and l.fy = yr.fy
  ),
  before as (select coalesce(sum(debit - credit), 0) v from rows_ where p_from is not null and vch_date < p_from),
  shown as (
    select r.*, (select v from op) + (select v from before)
             + sum(r.debit - r.credit) over (order by r.vch_date, r.vch_code, r.line_no) as running
      from rows_ r where (p_from is null or r.vch_date >= p_from) and (p_to is null or r.vch_date <= p_to)
  )
  select jsonb_build_object(
    'opening', (select v from op) + (select v from before),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', vch_date, 'type', vch_type, 'no', vch_no, 'dr', debit, 'cr', credit, 'bal', round(running, 2))
                       order by vch_date, vch_code, line_no) from shown), '[]'),
    'closing', (select v from op) + (select coalesce(sum(debit - credit), 0) from rows_ where p_to is null or vch_date <= p_to))
$$;
grant execute on function public.party_ledger(uuid, int, date, date) to authenticated;

-- ---------- follow-ups: owner or staff with the Collections pack see their shop's ----------
alter table public.followups add column if not exists company_id uuid references public.client_busy_companies on delete cascade;
alter table public.followups add column if not exists by_name text;
create or replace view public.followup_latest with (security_invoker = true) as
  select distinct on (client_id, party_code) client_id, company_id, party_code, channel, outcome, remarks, promised_amount, promised_date, next_date, by_user, by_name, at
    from public.followups order by client_id, party_code, at desc;
grant select on public.followup_latest to authenticated;

-- ---------- quotations made in the app ----------
alter table public.documents add column if not exists notes text;
alter table public.documents add column if not exists party_mobile text;
alter table public.documents add column if not exists total numeric(14,2);
alter table public.document_lines add column if not exists unit text;
alter table public.document_lines add column if not exists gst_rate numeric(5,2);
create unique index if not exists documents_app_no on public.documents (client_id, kind, app_no) where app_no is not null;
-- next number for a shop's quotation: Q/2627/0001 (FY of the date), worked out on the server so two phones never clash
create or replace function public.next_doc_no(p_kind text, p_date date) returns text language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id(); fy text; n int;
begin
  if cid is null or not app.has_pack('sales') then raise exception 'not allowed' using errcode = '42501'; end if;
  fy := case when extract(month from p_date) >= 4 then to_char(p_date, 'YY') || to_char(p_date + interval '1 year', 'YY')
             else to_char(p_date - interval '1 year', 'YY') || to_char(p_date, 'YY') end;
  perform pg_advisory_xact_lock(hashtext(cid::text || p_kind));
  select coalesce(max(nullif(split_part(app_no, '/', 3), '')::int), 0) + 1 into n
    from documents where client_id = cid and kind = p_kind and split_part(app_no, '/', 2) = fy;
  return (case when p_kind = 'quotation' then 'Q' else 'SO' end) || '/' || fy || '/' || lpad(n::text, 4, '0');
end $$;
revoke all on function public.next_doc_no(text, date) from public, anon;
grant execute on function public.next_doc_no(text, date) to authenticated;

-- owners use every pack their shop has (they give packs to staff; they never need to give them to themselves)
create or replace function app.has_pack(p text) returns boolean language sql stable security definer set search_path = public as $$
  select app.client_live(app.client_id())
     and exists (select 1 from client_packs cp where cp.client_id = app.client_id() and cp.pack = p and cp.enabled)
     and exists (select 1 from users u where u.id = app.user_id() and u.client_id = app.client_id() and u.active
                 and (p = 'base' or u.role = 'owner' or exists (select 1 from pack_access pa where pa.user_id = u.id and pa.pack = p))) $$;
