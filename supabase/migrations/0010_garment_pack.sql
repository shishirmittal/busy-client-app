-- 0010: Garment pack — every tagged piece (barcode) with its brand / style / design, from Busy's ItemParamDet.
-- Busy Link sends one row per barcode; the app reads it only through the garment_* functions below,
-- which check the client wall, the pack and (for cost) that the person is the owner.

insert into packs(code, name, writes_busy, sort, blurb)
values ('garment', 'Garment', false, 13, 'Scan a tag, stock by brand / style / design, old stock, supplier sell-through')
on conflict (code) do update set name = excluded.name, blurb = excluded.blurb, sort = excluded.sort;

-- Busy's names for the three piece details (Brand, Style, D.no.) come across as groups of kind 'param'
alter table busy_groups drop constraint busy_groups_kind_check;
alter table busy_groups add constraint busy_groups_kind_check check (kind in ('account', 'item', 'godown', 'param'));

create table if not exists public.busy_pieces (
  client_id uuid not null references public.clients on delete cascade,
  company_id uuid not null references public.client_busy_companies on delete cascade,
  bcn text not null,
  item_code int, godown_code int,
  p1 text, p2 text, p3 text,
  tag_price numeric, cost numeric, qty numeric not null default 0,
  in_date date, in_type int, in_party int,
  sold_date date, sold_rate numeric, sold_party int, sold_count int not null default 0,
  last_date date,
  synced_at timestamptz not null default now(),
  primary key (client_id, company_id, bcn)
);
alter table public.busy_pieces enable row level security;
-- no read policy: the app reads pieces only through the functions below
create index if not exists busy_pieces_stock on public.busy_pieces (client_id, company_id, qty, in_date);
create index if not exists busy_pieces_p on public.busy_pieces (client_id, company_id, p1, p2);

create or replace function app.garment_ok(p_company uuid) returns boolean language sql stable security definer set search_path = public as $$
  select app.has_pack('garment') and exists (select 1 from client_busy_companies c where c.id = p_company and c.client_id = app.client_id())
$$;

-- labels for the three details and the shop's headline figures
create or replace function public.garment_home(p_company uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := app.is_owner(); r jsonb;
begin
  if not app.garment_ok(p_company) then return jsonb_build_object('off', true); end if;
  select jsonb_build_object(
    'labels', coalesce((select jsonb_object_agg(code::text, name) from busy_groups where client_id = app.client_id() and company_id = p_company and kind = 'param'), '{}'),
    'pieces', count(*) filter (where qty > 0),
    'tag_value', coalesce(sum(tag_price) filter (where qty > 0), 0),
    'cost_value', case when own then coalesce(sum(cost) filter (where qty > 0), 0) end,
    'old90', count(*) filter (where qty > 0 and in_date < current_date - 90),
    'old180', count(*) filter (where qty > 0 and in_date < current_date - 180),
    'sold30', count(*) filter (where sold_date >= current_date - 30),
    'sold30_value', coalesce(sum(sold_rate) filter (where sold_date >= current_date - 30), 0),
    'last_sync', max(synced_at))
  into r from busy_pieces where client_id = app.client_id() and company_id = p_company;
  return r;
end $$;

-- stock grouped by one detail (1 = brand, 2 = style, 3 = design), inside the chosen brand / style
create or replace function public.garment_groups(p_company uuid, p_level int, p_p1 text default null, p_p2 text default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := app.is_owner();
begin
  if not app.garment_ok(p_company) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(g order by g.pieces desc, g.name) from (
    select coalesce(nullif(trim(case p_level when 1 then p1 when 2 then p2 else p3 end), ''), '—') as name,
           count(*) filter (where qty > 0) as pieces,
           coalesce(sum(tag_price) filter (where qty > 0), 0) as tag_value,
           case when own then coalesce(sum(cost) filter (where qty > 0), 0) end as cost_value,
           count(*) filter (where sold_date >= current_date - 30) as sold30,
           min(in_date) filter (where qty > 0) as oldest
      from busy_pieces
     where client_id = app.client_id() and company_id = p_company
       and (p_p1 is null or coalesce(nullif(trim(p1), ''), '—') = p_p1)
       and (p_p2 is null or coalesce(nullif(trim(p2), ''), '—') = p_p2)
     group by 1 having count(*) filter (where qty > 0) > 0 or count(*) filter (where sold_date >= current_date - 30) > 0
     limit 300) g), '[]');
end $$;

-- pieces in stock (or one barcode / design search), newest first
create or replace function public.garment_pieces(p_company uuid, p_p1 text default null, p_p2 text default null, p_p3 text default null, p_q text default null, p_old int default null, p_party int default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := app.is_owner(); q text := nullif(trim(coalesce(p_q, '')), '');
begin
  if not app.garment_ok(p_company) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x.in_date desc nulls last, x.bcn) from (
    select p.bcn, p.p1, p.p2, p.p3, p.tag_price, case when own then p.cost end as cost, p.qty, p.in_date, p.sold_date, p.sold_rate,
           i.name as item_name
      from busy_pieces p left join busy_items i on i.client_id = p.client_id and i.company_id = p.company_id and i.code = p.item_code
     where p.client_id = app.client_id() and p.company_id = p_company
       and (q is not null or p.qty > 0)
       and (q is null or p.bcn ilike q || '%' or p.p1 ilike '%' || q || '%' or p.p2 ilike '%' || q || '%' or p.p3 ilike '%' || q || '%')
       and (p_p1 is null or coalesce(nullif(trim(p.p1), ''), '—') = p_p1)
       and (p_p2 is null or coalesce(nullif(trim(p.p2), ''), '—') = p_p2)
       and (p_p3 is null or coalesce(nullif(trim(p.p3), ''), '—') = p_p3)
       and (p_old is null or p.in_date < current_date - p_old)
       and (p_party is null or p.in_party = p_party)
     order by p.in_date desc nulls last limit 200) x), '[]');
end $$;

-- one piece by its barcode: everything about it
create or replace function public.garment_piece(p_company uuid, p_bcn text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := app.is_owner(); r jsonb;
begin
  if not app.garment_ok(p_company) then return null; end if;
  select jsonb_build_object('bcn', p.bcn, 'p1', p.p1, 'p2', p.p2, 'p3', p.p3, 'tag_price', p.tag_price, 'cost', case when own then p.cost end,
           'qty', p.qty, 'in_date', p.in_date, 'in_type', p.in_type, 'sold_date', p.sold_date, 'sold_rate', p.sold_rate, 'sold_count', p.sold_count,
           'item_name', i.name, 'godown', g.name, 'supplier', s.name, 'buyer', b.name, 'last_date', p.last_date)
    into r
    from busy_pieces p
    left join busy_items i on i.client_id = p.client_id and i.company_id = p.company_id and i.code = p.item_code
    left join busy_groups g on g.client_id = p.client_id and g.company_id = p.company_id and g.kind = 'godown' and g.code = p.godown_code
    left join busy_accounts s on s.client_id = p.client_id and s.company_id = p.company_id and s.code = p.in_party
    left join busy_accounts b on b.client_id = p.client_id and b.company_id = p.company_id and b.code = p.sold_party
   where p.client_id = app.client_id() and p.company_id = p_company and upper(p.bcn) = upper(trim(p_bcn));
  return r;
end $$;

-- old stock: pieces in stock bought more than p_days ago, by supplier
create or replace function public.garment_old(p_company uuid, p_days int default 90) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare own boolean := app.is_owner();
begin
  if not app.garment_ok(p_company) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x.pieces desc) from (
    select p.in_party as party, case when p.in_type = 1 then 'Opening stock' else coalesce(a.name, 'Unknown') end as name,
           count(*) as pieces, coalesce(sum(p.tag_price), 0) as tag_value, case when own then coalesce(sum(p.cost), 0) end as cost_value, min(p.in_date) as oldest
      from busy_pieces p left join busy_accounts a on a.client_id = p.client_id and a.company_id = p.company_id and a.code = p.in_party
     where p.client_id = app.client_id() and p.company_id = p_company and p.qty > 0 and p.in_date < current_date - greatest(p_days, 1)
     group by 1, 2 limit 200) x), '[]');
end $$;

-- sold vs bought by supplier, for pieces bought from p_from
create or replace function public.garment_suppliers(p_company uuid, p_from date) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not app.garment_ok(p_company) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x order by x.bought desc) from (
    select p.in_party as party, coalesce(a.name, 'Unknown') as name,
           count(*) as bought, count(*) filter (where p.sold_count > 0) as sold, count(*) filter (where p.qty > 0) as in_stock,
           round(avg(p.sold_date - p.in_date) filter (where p.sold_count > 0)) as days_to_sell,
           coalesce(sum(p.tag_price) filter (where p.qty > 0), 0) as stock_tag_value
      from busy_pieces p left join busy_accounts a on a.client_id = p.client_id and a.company_id = p.company_id and a.code = p.in_party
     where p.client_id = app.client_id() and p.company_id = p_company and p.in_type = 2 and p.in_date >= p_from
     group by 1, 2 limit 300) x), '[]');
end $$;

revoke all on function public.garment_home(uuid), public.garment_groups(uuid, int, text, text), public.garment_pieces(uuid, text, text, text, text, int, int),
  public.garment_piece(uuid, text), public.garment_old(uuid, int), public.garment_suppliers(uuid, date) from public, anon;
grant execute on function public.garment_home(uuid), public.garment_groups(uuid, int, text, text), public.garment_pieces(uuid, text, text, text, text, int, int),
  public.garment_piece(uuid, text), public.garment_old(uuid, int), public.garment_suppliers(uuid, date) to authenticated;
revoke all on function app.garment_ok(uuid) from public, anon;
grant execute on function app.garment_ok(uuid) to authenticated;

-- the two test shops get the pack
insert into client_packs(client_id, pack) select id, 'garment' from clients where name in ('Demo Electricals', 'Roopvarsha Enterprises') on conflict do nothing;
