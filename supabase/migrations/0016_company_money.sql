-- 0016: our own company's money, for the control panel only.
-- Money in = client payments (already recorded). Money out = what we pay: Supabase, Vercel, hosting, domains,
-- Meta WhatsApp API, Expo, Google, and anything else. Regular bills are set up once and show every month as "due"
-- until they are marked paid. Only control-panel staff can see or change any of this.

create table if not exists company_bills (          -- a regular bill: same thing every month or every year
  id uuid primary key default gen_random_uuid(),
  name text not null,                                -- e.g. Supabase Pro
  category text not null default 'other',           -- hosting / database / domain / whatsapp / app_store / software / staff / office / other
  vendor text,
  amount numeric not null,                           -- usual amount, in its own currency
  currency text not null default 'INR',
  every text not null default 'month' check (every in ('month', 'year')),
  due_day int check (due_day between 1 and 31),
  due_month int check (due_month between 1 and 12),  -- for yearly bills
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists company_expenses (       -- one payment that went out
  id uuid primary key default gen_random_uuid(),
  bill_id uuid references company_bills(id),
  paid_on date not null default current_date,
  name text not null,
  category text not null default 'other',
  vendor text,
  amount numeric not null,                           -- in its own currency
  currency text not null default 'INR',
  amount_inr numeric not null,                       -- what it cost in rupees (card statement), used for totals
  mode text,                                         -- card / upi / bank / cash
  reference text,
  note text,
  by_name text,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by text
);
create index if not exists company_expenses_month on company_expenses (paid_on) where removed_at is null;

alter table company_bills enable row level security;
alter table company_expenses enable row level security;
-- no policies: only the control functions below (security definer, control staff only) read or write them

create or replace function public.ctl_money(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare r jsonb;
begin
  perform app.must_control();
  select jsonb_build_object(
    'in', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'paid_on', p.paid_on, 'client', c.name, 'amount', p.amount, 'mode', p.mode, 'months', p.months, 'note', p.note) order by p.paid_on desc)
                    from client_payments p join clients c on c.id = p.client_id where p.cancelled_at is null and p.paid_on between p_from and p_to), '[]'),
    'out', coalesce((select jsonb_agg(to_jsonb(e) - 'removed_at' - 'removed_by' order by e.paid_on desc, e.created_at desc)
                    from company_expenses e where e.removed_at is null and e.paid_on between p_from and p_to), '[]'),
    'bills', coalesce((select jsonb_agg(to_jsonb(b) order by b.active desc, b.name) from company_bills b), '[]'),
    -- month by month for the last 12 months up to p_to
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
        'in', coalesce((select sum(amount) from client_payments where cancelled_at is null and date_trunc('month', paid_on) = m), 0),
        'out', coalesce((select sum(amount_inr) from company_expenses where removed_at is null and date_trunc('month', paid_on) = m), 0)) order by m)
      from generate_series(date_trunc('month', p_to) - interval '11 months', date_trunc('month', p_to), interval '1 month') m),
    -- regular bills not yet paid in the month of p_to (yearly ones only in their month)
    'due', coalesce((select jsonb_agg(jsonb_build_object('bill_id', b.id, 'name', b.name, 'category', b.category, 'vendor', b.vendor, 'amount', b.amount, 'currency', b.currency, 'due_day', b.due_day) order by b.due_day nulls last, b.name)
      from company_bills b where b.active
        and (b.every = 'month' or b.due_month = extract(month from p_to))
        and not exists (select 1 from company_expenses e where e.bill_id = b.id and e.removed_at is null
                        and date_trunc('month', e.paid_on) = date_trunc('month', p_to::timestamp))), '[]')
  ) into r;
  return r;
end $function$;

create or replace function public.ctl_bill_save(p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare bid uuid := nullif(p->>'id', '')::uuid;
begin
  perform app.must_control();
  if coalesce(trim(p->>'name'), '') = '' or nullif(p->>'amount', '') is null then raise exception 'name_and_amount'; end if;
  if bid is null then
    insert into company_bills (name, category, vendor, amount, currency, every, due_day, due_month, note)
    values (trim(p->>'name'), coalesce(nullif(p->>'category', ''), 'other'), nullif(p->>'vendor', ''), (p->>'amount')::numeric,
            upper(coalesce(nullif(p->>'currency', ''), 'INR')), coalesce(nullif(p->>'every', ''), 'month'),
            nullif(p->>'due_day', '')::int, nullif(p->>'due_month', '')::int, nullif(p->>'note', '')) returning id into bid;
  else
    update company_bills set name = trim(p->>'name'), category = coalesce(nullif(p->>'category', ''), 'other'), vendor = nullif(p->>'vendor', ''),
      amount = (p->>'amount')::numeric, currency = upper(coalesce(nullif(p->>'currency', ''), 'INR')), every = coalesce(nullif(p->>'every', ''), 'month'),
      due_day = nullif(p->>'due_day', '')::int, due_month = nullif(p->>'due_month', '')::int, note = nullif(p->>'note', ''),
      active = coalesce((p->>'active')::boolean, active)
    where id = bid;
  end if;
  perform app.ctl_log(null, 'bill_saved', jsonb_build_object('name', p->>'name', 'amount', p->>'amount', 'currency', p->>'currency'));
  return bid;
end $function$;

create or replace function public.ctl_expense_save(p jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare eid uuid := nullif(p->>'id', '')::uuid; me text := (select name from control_staff where auth_user_id = auth.uid());
  cur text := upper(coalesce(nullif(p->>'currency', ''), 'INR')); inr numeric := nullif(p->>'amount_inr', '')::numeric;
begin
  perform app.must_control();
  if coalesce(trim(p->>'name'), '') = '' or nullif(p->>'amount', '') is null then raise exception 'name_and_amount'; end if;
  if inr is null then
    if cur = 'INR' then inr := (p->>'amount')::numeric; else raise exception 'rupee_amount_needed'; end if;
  end if;
  if eid is null then
    insert into company_expenses (bill_id, paid_on, name, category, vendor, amount, currency, amount_inr, mode, reference, note, by_name)
    values (nullif(p->>'bill_id', '')::uuid, coalesce(nullif(p->>'paid_on', '')::date, current_date), trim(p->>'name'),
            coalesce(nullif(p->>'category', ''), 'other'), nullif(p->>'vendor', ''), (p->>'amount')::numeric, cur, inr,
            nullif(p->>'mode', ''), nullif(p->>'reference', ''), nullif(p->>'note', ''), me) returning id into eid;
  else
    update company_expenses set paid_on = coalesce(nullif(p->>'paid_on', '')::date, paid_on), name = trim(p->>'name'),
      category = coalesce(nullif(p->>'category', ''), 'other'), vendor = nullif(p->>'vendor', ''), amount = (p->>'amount')::numeric,
      currency = cur, amount_inr = inr, mode = nullif(p->>'mode', ''), reference = nullif(p->>'reference', ''), note = nullif(p->>'note', '')
    where id = eid and removed_at is null;
  end if;
  perform app.ctl_log(null, 'expense_saved', jsonb_build_object('name', p->>'name', 'amount_inr', inr, 'paid_on', p->>'paid_on'));
  return eid;
end $function$;

-- Entries are never erased, only marked removed (kept for the record).
create or replace function public.ctl_expense_remove(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $function$
begin
  perform app.must_control();
  update company_expenses set removed_at = now(), removed_by = (select name from control_staff where auth_user_id = auth.uid())
  where id = p_id and removed_at is null;
  perform app.ctl_log(null, 'expense_removed', jsonb_build_object('id', p_id));
end $function$;

grant execute on function public.ctl_money(date, date), public.ctl_bill_save(jsonb), public.ctl_expense_save(jsonb), public.ctl_expense_remove(uuid) to authenticated;
