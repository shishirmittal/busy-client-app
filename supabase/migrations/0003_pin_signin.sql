-- Sign-in with mobile + PIN. All PIN logic lives here; only our server (service role) may call these.
-- Rule: 5 wrong PINs = locked 15 minutes. Starting PIN works once, 48 hours. Own PIN never readable.

create table public.setup_tokens (
  token_hash text primary key,
  user_id uuid not null references public.users on delete cascade,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table public.setup_tokens enable row level security;
alter table public.setup_tokens force row level security;
revoke all on public.setup_tokens from anon, authenticated;

create or replace function app.easy_pin(p_pin text, p_mobile text) returns boolean language sql immutable set search_path = '' as $$
  select p_pin !~ '^[0-9]{4}$'
      or p_pin ~ '^(.)\1{3}$'                                   -- 0000, 1111 …
      or p_pin in ('1234','2345','3456','4567','5678','6789','0123','9876','8765','7654','6543','5432','4321','3210','1212','2121','6969','1122','1010','2020')
      or position(p_pin in coalesce(p_mobile,'')) > 0           -- part of own mobile
$$;

-- one place for the try counter
create or replace function app.pin_fail(p_user uuid) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t int;
begin
  insert into user_pins(user_id, client_id) select id, client_id from users where id = p_user on conflict (user_id) do nothing;
  update user_pins set failed_tries = failed_tries + 1,
         locked_until = case when failed_tries + 1 >= 5 then now() + interval '15 minutes' else locked_until end
   where user_id = p_user returning failed_tries into t;
  if t >= 5 then
    update user_pins set failed_tries = 0 where user_id = p_user;
    return jsonb_build_object('ok', false, 'why', 'locked', 'minutes', 15);
  end if;
  return jsonb_build_object('ok', false, 'why', 'wrong_pin', 'tries_left', 5 - t);
end $$;

-- Daily sign-in: mobile + own PIN
create or replace function public.pin_signin(p_mobile text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u users; p user_pins;
begin
  select * into u from users where mobile = p_mobile and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
  if not exists (select 1 from clients c where c.id = u.client_id and c.status in ('trial','active')) then
    return jsonb_build_object('ok', false, 'why', 'shop_paused'); end if;
  select * into p from user_pins where user_id = u.id;
  if p.locked_until is not null and p.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'minutes', ceil(extract(epoch from p.locked_until - now()) / 60)); end if;
  if p.pin_hash is null then return jsonb_build_object('ok', false, 'why', 'no_own_pin'); end if;
  if p.pin_hash <> crypt(p_pin, p.pin_hash) then return app.pin_fail(u.id); end if;
  update user_pins set failed_tries = 0, locked_until = null where user_id = u.id;
  return jsonb_build_object('ok', true, 'user_id', u.id, 'client_id', u.client_id, 'name', u.name, 'role', u.role);
end $$;

-- First time on a phone: mobile + starting PIN → one-time setup token (15 min) to set own PIN
create or replace function public.pin_first(p_mobile text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u users; s starting_pins; p user_pins; tok text;
begin
  select * into u from users where mobile = p_mobile and active;
  if not found then return jsonb_build_object('ok', false, 'why', 'unknown'); end if;
  select * into p from user_pins where user_id = u.id;
  if p.locked_until is not null and p.locked_until > now() then
    return jsonb_build_object('ok', false, 'why', 'locked', 'minutes', ceil(extract(epoch from p.locked_until - now()) / 60)); end if;
  select * into s from starting_pins where user_id = u.id and used_at is null and expires_at > now() order by expires_at desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'why', 'no_starting_pin'); end if;
  if s.pin_hash <> crypt(p_pin, s.pin_hash) then return app.pin_fail(u.id); end if;
  update starting_pins set used_at = now() where id = s.id;
  update user_pins set failed_tries = 0, locked_until = null where user_id = u.id;
  tok := encode(gen_random_bytes(24), 'hex');
  insert into setup_tokens(token_hash, user_id) values (encode(digest(tok, 'sha256'), 'hex'), u.id);
  return jsonb_build_object('ok', true, 'setup_token', tok, 'name', u.name);
end $$;

-- Set own PIN with the setup token
create or replace function public.pin_set(p_token text, p_pin text) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare t setup_tokens; u users;
begin
  delete from setup_tokens where token_hash = encode(digest(p_token, 'sha256'), 'hex') returning * into t;
  if not found or t.expires_at < now() then return jsonb_build_object('ok', false, 'why', 'start_again'); end if;
  select * into u from users where id = t.user_id and active;
  if app.easy_pin(p_pin, u.mobile) then
    insert into setup_tokens values (t.token_hash, t.user_id, t.expires_at);   -- let them try another PIN
    return jsonb_build_object('ok', false, 'why', 'easy_pin'); end if;
  insert into user_pins(user_id, client_id, pin_hash, set_at) values (u.id, u.client_id, crypt(p_pin, gen_salt('bf')), now())
    on conflict (user_id) do update set pin_hash = excluded.pin_hash, set_at = now(), failed_tries = 0, locked_until = null;
  return jsonb_build_object('ok', true, 'user_id', u.id, 'client_id', u.client_id, 'name', u.name, 'role', u.role);
end $$;

-- Make a starting PIN (owner for his staff, or the control panel for an owner). Returns the 4 digits once.
create or replace function public.make_starting_pin(p_user uuid, p_made_by text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare d text; u users;
begin
  select * into u from users where id = p_user and active;
  if not found then raise exception 'no such user'; end if;
  loop
    d := lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not app.easy_pin(d, u.mobile);
  end loop;
  update starting_pins set used_at = now() where user_id = p_user and used_at is null;   -- old one stops working
  insert into starting_pins(user_id, client_id, pin_hash, made_by) values (p_user, u.client_id, crypt(d, gen_salt('bf')), p_made_by);
  update pin_requests set done_at = now() where user_id = p_user and done_at is null;
  return d;
end $$;

-- "Forgot PIN" from the sign-in screen
create or replace function public.pin_forgot(p_mobile text) returns jsonb language plpgsql security definer set search_path = public as $$
declare u users;
begin
  select * into u from users where mobile = p_mobile and active;
  if found and not exists (select 1 from pin_requests where user_id = u.id and done_at is null) then
    insert into pin_requests(user_id, client_id) values (u.id, u.client_id);
  end if;
  return jsonb_build_object('ok', true);   -- same answer either way: never tells if a mobile exists
end $$;

revoke all on function public.pin_signin(text,text), public.pin_first(text,text), public.pin_set(text,text),
  public.make_starting_pin(uuid,text), public.pin_forgot(text), app.pin_fail(uuid), app.easy_pin(text,text) from public, anon, authenticated;
grant execute on function public.pin_signin(text,text), public.pin_first(text,text), public.pin_set(text,text),
  public.make_starting_pin(uuid,text), public.pin_forgot(text) to service_role;
grant usage on schema app to service_role;
grant execute on function app.pin_fail(uuid), app.easy_pin(text,text) to service_role;
