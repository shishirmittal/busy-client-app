-- 0017: scanning a tag on the sales invoice (Billing pack). One piece by its barcode number,
-- with what the invoice needs: the item, its tag price and whether Busy shows it as already sold.
create or replace function public.invoice_piece(p_company uuid, p_bcn text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $function$
declare r jsonb;
begin
  if not app.has_pack('billing') or not exists (select 1 from client_busy_companies c where c.id = p_company and c.client_id = app.client_id()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object('bcn', p.bcn, 'item_code', p.item_code, 'item_name', i.name, 'unit', i.unit, 'gst_rate', i.gst_rate,
           'sale_rate', i.sale_rate, 'mrp', i.mrp, 'p1', p.p1, 'p2', p.p2, 'p3', p.p3, 'tag_price', p.tag_price,
           'qty', p.qty, 'sold_date', p.sold_date, 'sold_count', p.sold_count)
    into r
    from busy_pieces p
    left join busy_items i on i.client_id = p.client_id and i.company_id = p.company_id and i.code = p.item_code
   where p.client_id = app.client_id() and p.company_id = p_company and upper(p.bcn) = upper(trim(p_bcn))
   limit 1;
  return r;
end $function$;
revoke all on function public.invoice_piece(uuid, text) from public, anon;
grant execute on function public.invoice_piece(uuid, text) to authenticated;
