-- Team (owner, in the app) and Control (Shishir, on the web) actions.
-- Every function checks who is calling inside the database; nothing trusts the app or the page.

-- ---------- control staff by email ----------
alter table public.control_staff add column if not exists email text unique;
alter table public.control_staff drop constraint if exists control_staff_pkey;
alter table public.control_staff alter column auth_user_id drop not null;
alter table public.control_staff add column if not exists id uuid primary key default gen_random_uuid();

create or replace function app.is_control() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from control_staff s
                 where s.active and lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
     and coalesce(auth.jwt() -> 'app_metadata' ->> 'client_id', '') = ''   -- a shop login can never be control
$$;
revoke all on function app.is_control() from public, anon;
grant execute on function app.is_control() to authenticated;

create or replace function app.must_control() returns void language plpgsql stable security definer set search_path = public as $$
begin if not app.is_control() then raise exception 'not allowed' using errcode = '42501'; end if; end $$;
create or replace function app.must_owner() returns void language plpgsql stable security definer set search_path = public as $$
begin if not app.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if; end $$;

create or replace function app.clean_mobile(m text) returns text language plpgsql immutable set search_path = '' as $$
declare d text := right(regexp_replace(coalesce(m,''), '\D', '', 'g'), 10);
begin if d !~ '^[6-9][0-9]{9}$' then raise exception 'bad mobile' using errcode = '22023'; end if; return d; end $$;

create or replace function app.ctl_log(p_client uuid, p_action text, p_details jsonb) returns void language sql security definer set search_path = public as $$
  insert into control_log(by_name, client_id, action, details) values (auth.jwt() ->> 'email', p_client, p_action, p_details) $$;
create or replace function app.act_log(p_action text, p_details jsonb) returns void language sql security definer set search_path = public as $$
  insert into activity_log(client_id, user_id, action, details) values (app.client_id(), app.user_id(), p_action, p_details) $$;

-- ---------- Team (owner in the app) ----------
create or replace function public.team_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  return jsonb_build_object(
    'plan', (select jsonb_build_object('name', p.name, 'renews_on', c.renews_on, 'status', c.status,
                     'user_limit', coalesce(c.user_limit, p.user_limit, 3))
             from clients c left join plans p on p.id = c.plan_id where c.id = cid),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'name', k.name,
                     'users', (select coalesce(jsonb_agg(pa.user_id), '[]') from pack_access pa where pa.client_id = cid and pa.pack = k.code))
                     order by k.code = 'base' desc, k.name)
             from client_packs cp join packs k on k.code = cp.pack where cp.client_id = cid and cp.enabled), '[]'),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile, 'role', u.role, 'active', u.active,
                     'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
                     'pin_asked', exists (select 1 from pin_requests r where r.user_id = u.id and r.done_at is null),
                     'packs', (select coalesce(jsonb_agg(pa.pack), '[]') from pack_access pa where pa.user_id = u.id))
                     order by u.role = 'owner' desc, u.name)
             from users u where u.client_id = cid), '[]'));
end $$;

create or replace function public.team_add_user(p_name text, p_mobile text, p_packs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id(); m text; uid uuid; lim int; n int; pin text;
begin
  perform app.must_owner();
  if coalesce(trim(p_name), '') = '' then raise exception 'name needed' using errcode = '22023'; end if;
  m := app.clean_mobile(p_mobile);
  select coalesce(c.user_limit, p.user_limit, 3) into lim from clients c left join plans p on p.id = c.plan_id where c.id = cid;
  select count(*) into n from users where client_id = cid and active;
  if n >= lim then return jsonb_build_object('ok', false, 'why', 'user_limit', 'limit', lim); end if;
  if exists (select 1 from users where mobile = m and active) then return jsonb_build_object('ok', false, 'why', 'mobile_taken'); end if;
  insert into users(client_id, name, mobile, role) values (cid, trim(p_name), m, 'staff') returning id into uid;
  insert into pack_access(user_id, client_id, pack, given_by)
    select uid, cid, x, app.user_id() from unnest(coalesce(p_packs, '{}')) x
    where x <> 'base' and exists (select 1 from client_packs cp where cp.client_id = cid and cp.pack = x and cp.enabled);
  pin := make_starting_pin(uid, (select name from users where id = app.user_id()));
  perform app.act_log('user_added', jsonb_build_object('user', uid, 'packs', p_packs));
  return jsonb_build_object('ok', true, 'user_id', uid, 'starting_pin', pin);
end $$;

create or replace function public.team_set_packs(p_user uuid, p_packs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  if not exists (select 1 from users where id = p_user and client_id = cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from pack_access where user_id = p_user;
  insert into pack_access(user_id, client_id, pack, given_by)
    select p_user, cid, x, app.user_id() from unnest(coalesce(p_packs, '{}')) x
    where x <> 'base' and exists (select 1 from client_packs cp where cp.client_id = cid and cp.pack = x and cp.enabled);
  perform app.act_log('packs_changed', jsonb_build_object('user', p_user, 'packs', p_packs));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.team_new_pin(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id(); pin text;
begin
  perform app.must_owner();
  if not exists (select 1 from users where id = p_user and client_id = cid and active) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_user = app.user_id() then return jsonb_build_object('ok', false, 'why', 'own_pin_from_control'); end if;
  pin := make_starting_pin(p_user, (select name from users where id = app.user_id()));
  perform app.act_log('new_starting_pin', jsonb_build_object('user', p_user));
  return jsonb_build_object('ok', true, 'starting_pin', pin);
end $$;

create or replace function public.team_set_active(p_user uuid, p_active boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid := app.client_id();
begin
  perform app.must_owner();
  if p_user = app.user_id() then return jsonb_build_object('ok', false, 'why', 'not_self'); end if;
  update users set active = p_active where id = p_user and client_id = cid and role = 'staff';
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.act_log(case when p_active then 'user_on' else 'user_off' end, jsonb_build_object('user', p_user));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Control (Shishir on the web) ----------
create or replace function public.ctl_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return jsonb_build_object(
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_month', p.price_month, 'user_limit', p.user_limit,
              'packs', (select coalesce(jsonb_agg(pp.pack), '[]') from plan_packs pp where pp.plan_id = p.id)) order by p.price_month nulls first) from plans p where p.active), '[]'),
    'packs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'writes_busy', writes_busy) order by name) from packs),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'city', c.city, 'gstin', c.gstin, 'status', c.status,
              'plan_id', c.plan_id, 'plan', p.name, 'renews_on', c.renews_on, 'trial_ends', c.trial_ends,
              'user_limit', coalesce(c.user_limit, p.user_limit, 3),
              'users', (select count(*) from users u where u.client_id = c.id and u.active),
              'owner', (select jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile,
                         'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null))
                        from users u where u.client_id = c.id and u.role = 'owner' order by u.created_at limit 1),
              'packs', (select coalesce(jsonb_agg(cp.pack), '[]') from client_packs cp where cp.client_id = c.id and cp.enabled),
              'writing', (select jsonb_build_object('on', w.writing_on, 'consent', w.consent_signed_on, 'paused', w.paused_reason) from write_permission w where w.client_id = c.id),
              'last_sync', (select max(finished_at) from sync_runs s where s.client_id = c.id))
             order by c.created_at desc) from clients c left join plans p on p.id = c.plan_id), '[]'));
end $$;

create or replace function public.ctl_save_plan(p_id uuid, p_name text, p_price numeric, p_user_limit int, p_packs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare pid uuid := p_id;
begin
  perform app.must_control();
  if pid is null then insert into plans(name, price_month, user_limit) values (trim(p_name), p_price, p_user_limit) returning id into pid;
  else update plans set name = trim(p_name), price_month = p_price, user_limit = p_user_limit where id = pid; end if;
  delete from plan_packs where plan_id = pid;
  insert into plan_packs(plan_id, pack) select pid, x from unnest(array_append(coalesce(p_packs, '{}'), 'base')) x group by x;
  perform app.ctl_log(null, 'plan_saved', jsonb_build_object('plan', pid, 'name', p_name, 'packs', p_packs));
  return jsonb_build_object('ok', true, 'id', pid);
end $$;

create or replace function public.ctl_add_client(p_name text, p_city text, p_gstin text, p_plan uuid, p_owner_name text, p_owner_mobile text, p_trial_days int) returns jsonb language plpgsql security definer set search_path = public as $$
declare cid uuid; m text; oid uuid; pin text;
begin
  perform app.must_control();
  m := app.clean_mobile(p_owner_mobile);
  if exists (select 1 from users where mobile = m and active) then return jsonb_build_object('ok', false, 'why', 'mobile_taken'); end if;
  insert into clients(name, city, gstin, plan_id, status, trial_ends)
    values (trim(p_name), nullif(trim(p_city), ''), nullif(upper(trim(p_gstin)), ''), p_plan,
            case when coalesce(p_trial_days, 0) > 0 then 'trial' else 'active' end,
            case when coalesce(p_trial_days, 0) > 0 then current_date + p_trial_days end)
    returning id into cid;
  insert into client_packs(client_id, pack) select cid, pack from plan_packs where plan_id = p_plan
    union select cid, 'base';
  insert into client_settings(client_id, shop_name) values (cid, trim(p_name));
  insert into write_permission(client_id) values (cid);
  insert into users(client_id, name, mobile, role) values (cid, trim(p_owner_name), m, 'owner') returning id into oid;
  pin := make_starting_pin(oid, 'control');
  perform app.ctl_log(cid, 'client_added', jsonb_build_object('name', p_name, 'owner', p_owner_name));
  return jsonb_build_object('ok', true, 'client_id', cid, 'starting_pin', pin);
end $$;

create or replace function public.ctl_update_client(p_id uuid, p_status text, p_plan uuid, p_renews_on date, p_user_limit int) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform app.must_control();
  update clients set status = coalesce(p_status, status), plan_id = coalesce(p_plan, plan_id), renews_on = p_renews_on, user_limit = p_user_limit where id = p_id;
  perform app.ctl_log(p_id, 'client_updated', jsonb_build_object('status', p_status, 'plan', p_plan, 'renews_on', p_renews_on, 'user_limit', p_user_limit));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ctl_set_packs(p_id uuid, p_packs text[]) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform app.must_control();
  update client_packs set enabled = false, changed_at = now() where client_id = p_id and pack <> 'base' and not (pack = any (p_packs));
  insert into client_packs(client_id, pack, enabled) select p_id, x, true from unnest(array_append(coalesce(p_packs, '{}'), 'base')) x group by x
    on conflict (client_id, pack) do update set enabled = true, changed_at = now();
  delete from pack_access pa where pa.client_id = p_id and not exists (select 1 from client_packs cp where cp.client_id = p_id and cp.pack = pa.pack and cp.enabled);
  perform app.ctl_log(p_id, 'packs_set', jsonb_build_object('packs', p_packs));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ctl_owner_pin(p_client uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare oid uuid; pin text;
begin
  perform app.must_control();
  select id into oid from users where client_id = p_client and role = 'owner' and active order by created_at limit 1;
  if oid is null then return jsonb_build_object('ok', false, 'why', 'no_owner'); end if;
  pin := make_starting_pin(oid, 'control');
  perform app.ctl_log(p_client, 'owner_starting_pin', '{}');
  return jsonb_build_object('ok', true, 'starting_pin', pin);
end $$;

create or replace function public.ctl_set_writing(p_client uuid, p_on boolean, p_consent_by text, p_consent_on date) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform app.must_control();
  if p_on and (p_consent_on is null or coalesce(p_consent_by, '') = '') then return jsonb_build_object('ok', false, 'why', 'consent_needed'); end if;
  insert into write_permission(client_id, writing_on, consent_signed_by, consent_signed_on) values (p_client, p_on, p_consent_by, p_consent_on)
    on conflict (client_id) do update set writing_on = p_on, consent_signed_by = coalesce(p_consent_by, write_permission.consent_signed_by),
      consent_signed_on = coalesce(p_consent_on, write_permission.consent_signed_on), paused_reason = case when p_on then null else write_permission.paused_reason end;
  perform app.ctl_log(p_client, case when p_on then 'writing_on' else 'writing_off' end, jsonb_build_object('consent_by', p_consent_by));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ctl_log_list(p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform app.must_control();
  return coalesce((select jsonb_agg(x) from (select l.at, l.by_name, c.name as client, l.action, l.details from control_log l left join clients c on c.id = l.client_id order by l.at desc limit p_limit) x), '[]');
end $$;

-- make_starting_pin is called inside the above as their owner; keep it closed to everyone else
revoke all on function public.team_overview(), public.team_add_user(text,text,text[]), public.team_set_packs(uuid,text[]), public.team_new_pin(uuid), public.team_set_active(uuid,boolean),
  public.ctl_overview(), public.ctl_save_plan(uuid,text,numeric,int,text[]), public.ctl_add_client(text,text,text,uuid,text,text,int), public.ctl_update_client(uuid,text,uuid,date,int),
  public.ctl_set_packs(uuid,text[]), public.ctl_owner_pin(uuid), public.ctl_set_writing(uuid,boolean,text,date), public.ctl_log_list(int) from public, anon;
grant execute on function public.team_overview(), public.team_add_user(text,text,text[]), public.team_set_packs(uuid,text[]), public.team_new_pin(uuid), public.team_set_active(uuid,boolean),
  public.ctl_overview(), public.ctl_save_plan(uuid,text,numeric,int,text[]), public.ctl_add_client(text,text,text,uuid,text,text,int), public.ctl_update_client(uuid,text,uuid,date,int),
  public.ctl_set_packs(uuid,text[]), public.ctl_owner_pin(uuid), public.ctl_set_writing(uuid,boolean,text,date), public.ctl_log_list(int) to authenticated;
revoke all on function app.must_control(), app.must_owner(), app.clean_mobile(text), app.ctl_log(uuid,text,jsonb), app.act_log(text,jsonb) from public, anon;

-- starter plans (prices left empty until Shishir sets them)
insert into plans(name, user_limit) values ('Starter', 3), ('Pro', 8), ('Business', 20) on conflict (name) do nothing;
insert into plan_packs(plan_id, pack) select p.id, x from plans p, unnest(array['base','collections']) x where p.name = 'Starter' on conflict do nothing;
insert into plan_packs(plan_id, pack) select p.id, x from plans p, unnest(array['base','collections','whatsapp','sales','owner_control']) x where p.name = 'Pro' on conflict do nothing;
insert into plan_packs(plan_id, pack) select p.id, x from plans p, unnest(array['base','collections','whatsapp','sales','owner_control','warehouse','accounts_gst','leads','portal']) x where p.name = 'Business' on conflict do nothing;
