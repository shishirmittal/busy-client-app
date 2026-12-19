-- 0009: owner home with real figures, stock screen (godown names), purchase rate for owners only.

-- godowns come across as their own kind of group
alter table busy_groups drop constraint busy_groups_kind_check;
alter table busy_groups add constraint busy_groups_kind_check check (kind in ('account', 'item', 'godown'));

-- staff never read the purchase rate (it shows the margin); owners get it through item_costs()
revoke select on busy_items from authenticated;
grant select (client_id, company_id, code, name, print_name, alias, unit, group_code, mrp, sale_rate, gst_rate, hsn, retired, synced_at) on busy_items to authenticated;

create or replace function public.item_costs(p_company uuid, p_codes int[]) returns jsonb language sql stable security definer set search_path = public as $$
  select case when app.is_owner() and app.client_live(app.client_id()) then
    coalesce((select jsonb_object_agg(code::text, purchase_rate) from busy_items
      where client_id = app.client_id() and company_id = p_company and code = any(p_codes[1:200]) and purchase_rate is not null), '{}')
  else '{}'::jsonb end
$$;
revoke all on function public.item_costs(uuid, int[]) from public, anon;
grant execute on function public.item_costs(uuid, int[]) to authenticated;

-- the owner home's figures; runs as the caller, so the client wall and packs still decide what it sees
create or replace function public.owner_home(p_company uuid) returns jsonb language sql stable security invoker set search_path = public as $$
  with v as (
    select vch_type, vch_date, abs(amount) amt from busy_vouchers
     where company_id = p_company and not coalesce(cancelled, false) and vch_type in (3, 9, 14)
       and vch_date >= least(date_trunc('month', current_date)::date - interval '1 month', current_date - 7)::date),
  d as (select * from busy_dues where company_id = p_company and group_name in
          (select distinct a.group_name from busy_accounts a where a.company_id = p_company and a.route ilike '%Sundry Debtors%') and balance > 0.99)
  select jsonb_build_object(
    'today', current_date,
    'last_entry', (select max(vch_date) from busy_vouchers where company_id = p_company and vch_type = 9),
    'sales_today', coalesce((select sum(case when vch_type = 9 then amt else -amt end) from v where vch_type in (3, 9) and vch_date = current_date), 0),
    'sales_last_week_day', coalesce((select sum(case when vch_type = 9 then amt else -amt end) from v where vch_type in (3, 9) and vch_date = current_date - 7), 0),
    'invoices_today', (select count(*) from v where vch_type = 9 and vch_date = current_date),
    'month_so_far', coalesce((select sum(case when vch_type = 9 then amt else -amt end) from v where vch_type in (3, 9) and vch_date >= date_trunc('month', current_date)), 0),
    'last_month_same_days', coalesce((select sum(case when vch_type = 9 then amt else -amt end) from v where vch_type in (3, 9)
        and vch_date >= (date_trunc('month', current_date) - interval '1 month')::date
        and vch_date <= (current_date - interval '1 month')::date), 0),
    'collected_today', coalesce((select sum(amt) from v where vch_type = 14 and vch_date = current_date), 0),
    'receipts_today', (select count(*) from v where vch_type = 14 and vch_date = current_date),
    'to_collect', coalesce((select sum(balance) from d), 0),
    'owing_count', (select count(*) from d),
    'old_dues', coalesce((select sum(balance) from d where coalesce(last_date, '1900-01-01') < current_date - 40), 0),
    'top_dues', coalesce((select jsonb_agg(t) from (select code, name, station, balance, last_date from d order by balance desc limit 5) t), '[]'))
$$;
grant execute on function public.owner_home(uuid) to authenticated;
