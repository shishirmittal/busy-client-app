-- Control panel fixes from test round 1 (20 Dec 2026):
--  · Busy link tile shows the computer that sent the last copy, and every computer by its own last-seen (not an old test PC).
--  · The Busy company line carries the company's name.
--  · People tile lists the staff, not just the owner.
--  · Packs show only the four listed packs with their yearly prices.
--  · Recent activity includes the shop's own events: staff added, owner signed in, Busy connected, first copy.

-- owner sign-ins go into the shop's activity (staff sign-ins are not logged, too many)
create or replace function public.pin_signin(p_mobile text, p_pin text) returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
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
  if u.role = 'owner' then
    insert into activity_log(client_id, user_id, action, details) values (u.client_id, u.id, 'signed_in', jsonb_build_object('name', u.name));
  end if;
  return jsonb_build_object('ok', true, 'user_id', u.id, 'client_id', u.client_id, 'name', u.name, 'role', u.role);
end $function$;

-- Busy connected (a company first seen) and the first full copy
create or replace function app.log_busy_connected() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into activity_log(client_id, user_id, action, details)
    values (new.client_id, null, 'busy_connected', jsonb_build_object('company', coalesce(new.company_name, new.company_code), 'engine', new.engine));
  return new;
end $$;
drop trigger if exists busy_connected_log on client_busy_companies;
create trigger busy_connected_log after insert on client_busy_companies for each row execute function app.log_busy_connected();

create or replace function app.log_first_copy() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ok and coalesce(old.ok, false) = false and new.finished_at is not null
     and not exists (select 1 from sync_runs r where r.company_id = new.company_id and r.ok and r.id <> new.id) then
    insert into activity_log(client_id, user_id, action, details)
      values (new.client_id, null, 'first_copy', jsonb_build_object('rows', new.rows_in,
        'pc', (select t.pc_name from tool_installs t where t.id = new.install_id),
        'company', (select coalesce(b.company_name, b.company_code) from client_busy_companies b where b.id = new.company_id)));
  end if;
  return new;
end $$;
drop trigger if exists first_copy_log on sync_runs;
create trigger first_copy_log after update on sync_runs for each row execute function app.log_first_copy();

create or replace function public.ctl_overview() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  perform app.must_control();
  return jsonb_build_object(
    'today', current_date,
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_month', p.price_month, 'user_limit', p.user_limit,
              'clients', (select count(*) from clients c where c.plan_id = p.id),
              'packs', (select coalesce(jsonb_agg(pp.pack), '[]') from plan_packs pp where pp.plan_id = p.id)) order by p.price_month nulls first, p.name) from plans p where p.active), '[]'),
    'packs', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'writes_busy', writes_busy, 'tagline', tagline, 'price_year', price_year, 'blurb', blurb) order by sort) from packs where listed),
    'collected_month', (select coalesce(sum(amount), 0) from client_payments where cancelled_at is null and date_trunc('month', paid_on) = date_trunc('month', current_date)),
    'clients', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'city', c.city, 'gstin', c.gstin, 'status', c.status,
              'address', s.address, 'created_at', c.created_at,
              'plan_id', c.plan_id, 'plan', p.name, 'price_month', p.price_month, 'renews_on', c.renews_on, 'trial_ends', c.trial_ends,
              'trial_over', c.status = 'trial' and c.trial_ends < current_date,
              'user_limit', coalesce(c.user_limit, p.user_limit, 3), 'own_limit', c.user_limit,
              'users', (select count(*) from users u where u.client_id = c.id and u.active),
              'staff', (select count(*) from users u where u.client_id = c.id and u.active and u.role = 'staff'),
              'staff_list', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile,
                              'packs', (select coalesce(jsonb_agg(pa.pack), '[]') from pack_access pa where pa.user_id = u.id),
                              'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
                              'last_active', (select max(coalesce(se.refreshed_at, se.updated_at, se.created_at)) from auth.sessions se where se.user_id = u.auth_user_id))
                              order by u.name), '[]') from users u where u.client_id = c.id and u.active and u.role = 'staff'),
              'phones', (select count(*) from auth.sessions se join users u on u.auth_user_id = se.user_id
                          where u.client_id = c.id and u.active and (se.not_after is null or se.not_after > now())),
              'owner', (select jsonb_build_object('id', u.id, 'name', u.name, 'mobile', u.mobile,
                         'has_own_pin', exists (select 1 from user_pins up where up.user_id = u.id and up.pin_hash is not null),
                         'pin_asked', (select min(r.asked_at) from pin_requests r where r.user_id = u.id and r.done_at is null),
                         'last_active', (select max(coalesce(se.refreshed_at, se.updated_at, se.created_at)) from auth.sessions se where se.user_id = u.auth_user_id))
                        from users u where u.client_id = c.id and u.role = 'owner' and u.active order by u.created_at limit 1),
              'packs', (select coalesce(jsonb_agg(cp.pack), '[]') from client_packs cp join packs k on k.code = cp.pack where cp.client_id = c.id and cp.enabled and k.listed),
              'writing', (select jsonb_build_object('on', w.writing_on, 'consent', w.consent_signed_on, 'consent_by', w.consent_signed_by,
                           'series', w.voucher_series, 'paused', w.paused_reason) from write_permission w where w.client_id = c.id),
              'writes', jsonb_build_object(
                  'waiting', (select count(*) from busy_write_queue q where q.client_id = c.id and q.status in ('queued','sending','held')),
                  'failed', (select count(*) from busy_write_queue q where q.client_id = c.id and q.status = 'failed')),
              'companies', (select coalesce(jsonb_agg(jsonb_build_object('engine', b.engine, 'code', b.company_code, 'name', b.company_name, 'fy', b.fy_database, 'version', b.busy_version_seen) order by b.last_sync desc nulls last), '[]')
                            from client_busy_companies b where b.client_id = c.id),
              'tools', (select coalesce(jsonb_agg(jsonb_build_object('pc', t.pc_name, 'last_seen', t.last_seen, 'version', t.tool_version) order by t.last_seen desc nulls last), '[]')
                        from tool_installs t where t.client_id = c.id and t.cancelled_at is null),
              'last_pc', (select t.pc_name from sync_runs r join tool_installs t on t.id = r.install_id where r.client_id = c.id and r.finished_at is not null order by r.finished_at desc limit 1),
              'last_sync', (select max(finished_at) from sync_runs r where r.client_id = c.id),
              'last_sync_ok', (select r.ok from sync_runs r where r.client_id = c.id and r.finished_at is not null order by r.finished_at desc limit 1),
              'last_payment', (select jsonb_build_object('amount', y.amount, 'paid_on', y.paid_on, 'months', y.months, 'mode', y.mode)
                               from client_payments y where y.client_id = c.id and y.cancelled_at is null order by y.paid_on desc, y.created_at desc limit 1),
              'activity', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
                            select * from (
                              select l.at, l.action, l.details, l.by_name from control_log l where l.client_id = c.id
                              union all
                              select a.at, a.action, a.details, u.name from activity_log a left join users u on u.id = a.user_id
                               where a.client_id = c.id and a.action in ('user_added', 'signed_in', 'busy_connected', 'first_copy', 'pin_changed')
                            ) y order by y.at desc limit 6) x))
             order by c.created_at desc) from clients c left join plans p on p.id = c.plan_id left join client_settings s on s.client_id = c.id), '[]'));
end $function$;

-- Change packs works on the four listed packs only; hidden packs and the parts of Essentials (follow-ups, quotations)
-- are left alone, and staff keep a part as long as its pack is on.
create or replace function public.ctl_set_packs(p_id uuid, p_packs text[]) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  perform app.must_control();
  update client_packs cp set enabled = false, changed_at = now()
   where cp.client_id = p_id and cp.pack <> 'base' and not (cp.pack = any (p_packs))
     and exists (select 1 from packs k where k.code = cp.pack and k.listed);
  insert into client_packs(client_id, pack, enabled) select p_id, x, true from unnest(array_append(coalesce(p_packs, '{}'), 'base')) x
   where exists (select 1 from packs k where k.code = x and k.listed) group by x
    on conflict (client_id, pack) do update set enabled = true, changed_at = now();
  delete from pack_access pa where pa.client_id = p_id and not app.client_has(p_id, pa.pack);
  perform app.ctl_log(p_id, 'packs_set', jsonb_build_object('packs', p_packs));
  return jsonb_build_object('ok', true);
end $function$;
