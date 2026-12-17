-- Control panel v2 (18 Dec 2026): edit client + owner, payments, people and phones, Busy link,
-- owner PIN requests reach control, trials end by themselves.

-- ---------- a shop is "live" only while trial (not over) or active ----------
create or replace function app.client_live(p_client uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from clients c where c.id = p_client and (c.status = 'active' or (c.status = 'trial' and (c.trial_ends is null or c.trial_ends >= current_date))))
$$;
revoke all on function app.client_live(uuid) from public, anon;
grant execute on function app.client_live(uuid) to authenticated;

-- every data rule goes through has_pack: a trial that is over now shows nothing, even on a phone already signed in
create or replace function app.has_pack(p text) returns boolean language sql stable security definer set search_path = public as $$
  select app.client_live(app.client_id())
     and exists (select 1 from client_packs cp where cp.client_id = app.client_id() and cp.pack = p and cp.enabled)
     and (p = 'base' or exists (select 1 from pack_access pa where pa.user_id = app.user_id() and pa.pack = p))
     and exists (select 1 from users u where u.id = app.user_id() and u.client_id = app.client_id() and u.active) $$;

-- daily sign-in refuses a shop whose trial is over (same answer as paused)
create or replace function public.pin_signin(p_mobile text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u users; p user_pins;
begin
  select * into u from users where mobile = p_mobile and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
  if not app.client_live(u.client_id) then
    return jsonb_build_object('ok', false, 'why', 'shop_paused'); end if;
  select * into p from user_pins where user_id = u.id;
  if p.locked_until is not null and p.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'minutes', ceil(extract(epoch from p.locked_until - now()) / 60)); end if;
  if p.pin_hash is null then return jsonb_build_object('ok', false, 'why', 'no_own_pin'); end if;
  if p.pin_hash <> crypt(p_pin, p.pin_hash) then return app.pin_fail(u.id); end if;
  update user_pins set failed_tries = 0, locked_until = null where user_id = u.id;
  return jsonb_build_object('ok', true, 'user_id', u.id, 'client_id', u.client_id, 'name', u.name, 'role', u.role);
end $$;
revoke all on function public.pin_signin(text, text) from public, anon, authenticated;

-- ---------- payments ----------
create table if not exists public.client_payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  months int not null check (months between 1 and 36),
  paid_on date not null,
  mode text not null check (mode in ('upi','bank','cheque','cash','other')),
  reference text,
  note text,
  renews_before date,
  renews_after date,
  by_name text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancel_reason text
);
create index if not exists client_payments_client on public.client_payments (client_id, paid_on desc);
alter table public.client_payments enable row level security;
alter table public.client_payments force row level security;
revoke all on public.client_payments from anon, authenticated;

-- ---------- overview: one call for the whole panel ----------
create or replace function public.ctl_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return jsonb_build_object(
    'today', current_date,
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_month', p.price_month, 'user_limit', p.user_limit,
              'clients', (select count(*) from clients c where c.plan_id = p.id),
              'packs', (select coalesce(jsonb_agg(pp.pack), '[]') from plan_packs pp where pp.plan_id = p.id)) order by p.price_month nulls first, p.name) from plans p where p.active), '[]'),
    'packs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'writes_busy', writes_busy) order by code <> 'base', name) from packs),
    'collected_month', (select coalesce(sum(amount), 0) from client_payments where cancelled_at is null and date_trunc('month', paid_on) = date_trunc('month', current_date)),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'city', c.city, 'gstin', c.gstin, 'status', c.status,
              'address', s.address, 'created_at', c.created_at,
              'plan_id', c.plan_id, 'plan', p.name, 'price_month', p.price_month, 'renews_on', c.renews_on, 'trial_ends', c.trial_ends,
              'trial_over', c.status = 'trial' and c.trial_ends < current_date,
              'user_limit', coalesce(c.user_limit, p.user_limit, 3), 'own_limit', c.user_limit,
              'users', (select count(*) from users u where u.client_id = c.id and u.active),
              'staff', (select count(*) from users u where u.client_id = c.id and u.active and u.role = 'staff'),
              'phones', (select count(*) from auth.sessions se join users u on u.auth_user_id = se.user_id
                          where u.client_id = c.id and u.active and (se.not_after is null or se.not_after > now())),
              'owner', (select jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile,
                         'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
                         'pin_asked', (select min(r.asked_at) from pin_requests r where r.user_id = u.id and r.done_at is null),
                         'last_active', (select max(coalesce(se.refreshed_at, se.updated_at, se.created_at)) from auth.sessions se where se.user_id = u.auth_user_id))
                        from users u where u.client_id = c.id and u.role = 'owner' and u.active order by u.created_at limit 1),
              'packs', (select coalesce(jsonb_agg(cp.pack), '[]') from client_packs cp where cp.client_id = c.id and cp.enabled),
              'writing', (select jsonb_build_object('on', w.writing_on, 'consent', w.consent_signed_on, 'consent_by', w.consent_signed_by,
                           'series', w.voucher_series, 'paused', w.paused_reason) from write_permission w where w.client_id = c.id),
              'writes', jsonb_build_object(
                  'waiting', (select count(*) from busy_write_queue q where q.client_id = c.id and q.status in ('queued','sending','held')),
                  'failed', (select count(*) from busy_write_queue q where q.client_id = c.id and q.status = 'failed')),
              'companies', (select coalesce(jsonb_agg(jsonb_build_object('engine', b.engine, 'code', b.company_code, 'fy', b.fy_database, 'version', b.busy_version_seen)), '[]')
                            from client_busy_companies b where b.client_id = c.id),
              'tools', (select coalesce(jsonb_agg(jsonb_build_object('pc', t.pc_name, 'last_seen', t.last_seen)), '[]')
                        from tool_installs t where t.client_id = c.id and t.cancelled_at is null),
              'last_sync', (select max(finished_at) from sync_runs r where r.client_id = c.id),
              'last_sync_ok', (select r.ok from sync_runs r where r.client_id = c.id and r.finished_at is not null order by r.finished_at desc limit 1),
              'last_payment', (select jsonb_build_object('amount', y.amount, 'paid_on', y.paid_on, 'months', y.months, 'mode', y.mode)
                               from client_payments y where y.client_id = c.id and y.cancelled_at is null order by y.paid_on desc, y.created_at desc limit 1),
              'activity', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from
                            (select l.at, l.action, l.details, l.by_name from control_log l where l.client_id = c.id order by l.at desc limit 6) x))
             order by c.created_at desc) from clients c left join plans p on p.id = c.plan_id left join client_settings s on s.client_id = c.id), '[]'));
end $$;

-- ---------- edit client + owner in one go ----------
create or replace function public.ctl_save_client(p_id uuid, p_name text, p_city text, p_gstin text, p_address text,
    p_owner_name text, p_owner_mobile text, p_plan uuid, p_status text, p_trial_ends date, p_renews_on date,
    p_user_limit int, p_plan_packs boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare o users; m text; pin text; old clients;
begin
  perform app.must_control();
  if coalesce(trim(p_name), '') = '' then return jsonb_build_object('ok', false, 'why', 'name_needed'); end if;
  if p_status not in ('trial','active','paused','ended') then return jsonb_build_object('ok', false, 'why', 'bad_status'); end if;
  select * into old from clients where id = p_id;
  if not found then raise exception 'not found'; end if;
  select * into o from users where client_id = p_id and role = 'owner' and active order by created_at limit 1;
  m := app.clean_mobile(p_owner_mobile);
  if o.id is not null and m <> o.mobile and exists (select 1 from users where mobile = m and active and id <> o.id) then
    return jsonb_build_object('ok', false, 'why', 'mobile_taken'); end if;

  update clients set name = trim(p_name), city = nullif(trim(p_city), ''), gstin = nullif(upper(trim(p_gstin)), ''),
         plan_id = p_plan, status = p_status,
         trial_ends = case when p_status = 'trial' then p_trial_ends else trial_ends end,
         renews_on = p_renews_on, user_limit = p_user_limit
   where id = p_id;
  insert into client_settings(client_id, shop_name, address) values (p_id, trim(p_name), nullif(trim(p_address), ''))
    on conflict (client_id) do update set shop_name = excluded.shop_name, address = excluded.address;

  if p_plan_packs and p_plan is not null then
    perform public.ctl_set_packs(p_id, array(select pack from plan_packs where plan_id = p_plan));
  end if;

  if o.id is not null then
    update users set name = trim(p_owner_name) where id = o.id;
    if m <> o.mobile then
      -- new mobile: old PIN and every signed-in phone stop; the owner starts again with a new starting PIN
      update users set mobile = m where id = o.id;
      update user_pins set pin_hash = null, failed_tries = 0, locked_until = null where user_id = o.id;
      if o.auth_user_id is not null then delete from auth.sessions where user_id = o.auth_user_id; end if;
      pin := make_starting_pin(o.id, 'control');
    end if;
  end if;
  perform app.ctl_log(p_id, 'client_saved', jsonb_build_object('name', p_name, 'status', p_status, 'plan', p_plan,
          'mobile_changed', pin is not null, 'plan_packs', p_plan_packs));
  return jsonb_build_object('ok', true, 'starting_pin', pin);
end $$;

-- ---------- payments ----------
create or replace function public.ctl_record_payment(p_client uuid, p_amount numeric, p_months int, p_paid_on date,
    p_mode text, p_ref text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare c clients; newdate date; who text;
begin
  perform app.must_control();
  if coalesce(p_amount, 0) <= 0 then return jsonb_build_object('ok', false, 'why', 'amount_needed'); end if;
  if p_months is null or p_months < 1 or p_months > 36 then return jsonb_build_object('ok', false, 'why', 'months_needed'); end if;
  if p_paid_on is null then return jsonb_build_object('ok', false, 'why', 'date_needed'); end if;
  select * into c from clients where id = p_client for update;
  if not found then raise exception 'not found'; end if;
  -- paid while active and not yet due: extend from the renewal date; otherwise start from the day paid
  newdate := (case when c.status = 'active' and c.renews_on is not null and c.renews_on > p_paid_on then c.renews_on else p_paid_on end
              + make_interval(months => p_months))::date;
  select name into who from control_staff where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1;
  insert into client_payments(client_id, amount, months, paid_on, mode, reference, note, renews_before, renews_after, by_name)
    values (p_client, p_amount, p_months, p_paid_on, p_mode, nullif(trim(p_ref), ''), nullif(trim(p_note), ''), c.renews_on, newdate, who);
  update clients set status = 'active', trial_ends = null, renews_on = newdate where id = p_client;
  perform app.ctl_log(p_client, 'payment', jsonb_build_object('amount', p_amount, 'months', p_months, 'mode', p_mode, 'renews_on', newdate));
  return jsonb_build_object('ok', true, 'renews_on', newdate);
end $$;

create or replace function public.ctl_payments(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return coalesce((select jsonb_agg((to_jsonb(y) - 'client_id') || jsonb_build_object('client_id', y.client_id, 'client', c.name) order by y.paid_on desc, y.created_at desc)
                   from client_payments y join clients c on c.id = y.client_id
                   where p_client is null or y.client_id = p_client), '[]');
end $$;

-- a wrong entry is struck out, never deleted; the renewal date goes back if this was the latest payment
create or replace function public.ctl_cancel_payment(p_id uuid, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare y client_payments; latest uuid;
begin
  perform app.must_control();
  select * into y from client_payments where id = p_id and cancelled_at is null;
  if not found then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  if coalesce(trim(p_reason), '') = '' then return jsonb_build_object('ok', false, 'why', 'reason_needed'); end if;
  select id into latest from client_payments where client_id = y.client_id and cancelled_at is null order by created_at desc limit 1;
  update client_payments set cancelled_at = now(), cancel_reason = trim(p_reason) where id = p_id;
  if latest = p_id then update clients set renews_on = y.renews_before where id = y.client_id; end if;
  perform app.ctl_log(y.client_id, 'payment_cancelled', jsonb_build_object('amount', y.amount, 'reason', p_reason, 'renews_back', latest = p_id));
  return jsonb_build_object('ok', true, 'renews_back', latest = p_id);
end $$;

-- ---------- people and phones ----------
create or replace function public.ctl_people(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile, 'role', u.role, 'active', u.active,
            'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
            'locked', exists (select 1 from user_pins up where up.user_id = u.id and up.locked_until > now()),
            'pin_asked', (select min(r.asked_at) from pin_requests r where r.user_id = u.id and r.done_at is null),
            'starting_pin_open', exists (select 1 from starting_pins sp where sp.user_id = u.id and sp.used_at is null and sp.expires_at > now()),
            'packs', (select coalesce(jsonb_agg(pa.pack), '[]') from pack_access pa where pa.user_id = u.id),
            'phones', (select coalesce(jsonb_agg(jsonb_build_object('id', se.id, 'agent', se.user_agent, 'since', se.created_at,
                          'last', coalesce(se.refreshed_at, se.updated_at, se.created_at)) order by coalesce(se.refreshed_at, se.updated_at) desc), '[]')
                       from auth.sessions se where se.user_id = u.auth_user_id and (se.not_after is null or se.not_after > now())))
          order by u.role = 'staff', u.active desc, u.name) from users u where u.client_id = p_client), '[]');
end $$;

create or replace function public.ctl_user_pin(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare u users; pin text;
begin
  perform app.must_control();
  select * into u from users where id = p_user and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  pin := make_starting_pin(u.id, 'control');
  perform app.ctl_log(u.client_id, 'starting_pin', jsonb_build_object('user', u.name, 'role', u.role));
  return jsonb_build_object('ok', true, 'starting_pin', pin, 'name', u.name, 'mobile', u.mobile);
end $$;

create or replace function public.ctl_user_active(p_user uuid, p_on boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare u users;
begin
  perform app.must_control();
  select * into u from users where id = p_user;
  if not found then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  if u.role = 'owner' and not p_on then return jsonb_build_object('ok', false, 'why', 'owner_stays'); end if;
  if p_on and exists (select 1 from users where mobile = u.mobile and active and id <> u.id) then return jsonb_build_object('ok', false, 'why', 'mobile_taken'); end if;
  update users set active = p_on where id = p_user;
  if not p_on and u.auth_user_id is not null then delete from auth.sessions where user_id = u.auth_user_id; end if;
  perform app.ctl_log(u.client_id, case when p_on then 'user_on' else 'user_off' end, jsonb_build_object('user', u.name));
  return jsonb_build_object('ok', true);
end $$;

-- sign out one phone (p_session) or every phone of a person (p_user)
create or replace function public.ctl_sign_out(p_user uuid, p_session uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare u users; n int;
begin
  perform app.must_control();
  select * into u from users where id = p_user;
  if not found or u.auth_user_id is null then return jsonb_build_object('ok', false, 'why', 'not_found'); end if;
  delete from auth.sessions where user_id = u.auth_user_id and (p_session is null or id = p_session);
  get diagnostics n = row_count;
  perform app.ctl_log(u.client_id, 'phone_signed_out', jsonb_build_object('user', u.name, 'phones', n));
  return jsonb_build_object('ok', true, 'phones', n);
end $$;

-- ---------- log, per client or all ----------
drop function if exists public.ctl_log_list(int);
create or replace function public.ctl_log_list(p_limit int default 100, p_client uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return coalesce((select jsonb_agg(x) from (select l.at, l.by_name, l.client_id, c.name as client, l.action, l.details
      from control_log l left join clients c on c.id = l.client_id
      where p_client is null or l.client_id = p_client order by l.at desc limit least(coalesce(p_limit, 100), 500)) x), '[]');
end $$;

-- retire a plan nobody is on
create or replace function public.ctl_retire_plan(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform app.must_control();
  if exists (select 1 from clients where plan_id = p_id) then return jsonb_build_object('ok', false, 'why', 'plan_in_use'); end if;
  update plans set active = false where id = p_id;
  perform app.ctl_log(null, 'plan_retired', jsonb_build_object('plan', p_id));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.ctl_save_client(uuid,text,text,text,text,text,text,uuid,text,date,date,int,boolean), public.ctl_record_payment(uuid,numeric,int,date,text,text,text),
  public.ctl_payments(uuid), public.ctl_cancel_payment(uuid,text), public.ctl_people(uuid), public.ctl_user_pin(uuid), public.ctl_user_active(uuid,boolean),
  public.ctl_sign_out(uuid,uuid), public.ctl_log_list(int,uuid), public.ctl_retire_plan(uuid) from public, anon;
grant execute on function public.ctl_save_client(uuid,text,text,text,text,text,text,uuid,text,date,date,int,boolean), public.ctl_record_payment(uuid,numeric,int,date,text,text,text),
  public.ctl_payments(uuid), public.ctl_cancel_payment(uuid,text), public.ctl_people(uuid), public.ctl_user_pin(uuid), public.ctl_user_active(uuid,boolean),
  public.ctl_sign_out(uuid,uuid), public.ctl_log_list(int,uuid), public.ctl_retire_plan(uuid) to authenticated;

-- demo data: give the demo client a trial end date
update clients set trial_ends = current_date + 85 where name = 'Demo Electricals' and status = 'trial' and trial_ends is null;

-- days are Indian days (trial ends, renewals, "today")
alter database postgres set timezone to 'Asia/Kolkata';
alter role authenticator set timezone to 'Asia/Kolkata';
alter role authenticated set timezone to 'Asia/Kolkata';
alter role service_role set timezone to 'Asia/Kolkata';
