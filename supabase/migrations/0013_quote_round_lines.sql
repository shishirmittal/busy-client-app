-- Quotation lines are rounded to whole rupees and the total is the sum of the rounded lines, so they always agree.
-- Quotations carry their validity (days; 7 by default, Shishir 20 Dec 2026).
alter table documents add column if not exists valid_days int not null default 7;
create or replace function public.save_document(p_doc jsonb, p_lines jsonb) returns jsonb language plpgsql set search_path to 'public' as $function$
declare d documents; did uuid := nullif(p_doc->>'id', '')::uuid; tot numeric := 0; l jsonb; i int := 0;
begin
  if app.client_id() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'no_lines'; end if;
  if coalesce(trim(p_doc->>'party_name'), '') = '' then raise exception 'no_party'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    tot := tot + round((l->>'qty')::numeric * (l->>'rate')::numeric * (1 - coalesce((l->>'discount_pct')::numeric, 0) / 100), 0);
  end loop;
  if did is null then
    insert into documents (company_id, kind, party_code, party_name, party_mobile, doc_date, app_no, notes, total, valid_days)
    values (nullif(p_doc->>'company_id', '')::uuid, coalesce(p_doc->>'kind', 'quotation'), nullif(p_doc->>'party_code', '')::int,
            trim(p_doc->>'party_name'), nullif(p_doc->>'party_mobile', ''), coalesce((p_doc->>'doc_date')::date, current_date),
            next_doc_no(coalesce(p_doc->>'kind', 'quotation'), coalesce((p_doc->>'doc_date')::date, current_date)),
            nullif(p_doc->>'notes', ''), tot, coalesce(nullif(p_doc->>'valid_days', '')::int, 7))
    returning * into d;
  else
    update documents set party_code = nullif(p_doc->>'party_code', '')::int, party_name = trim(p_doc->>'party_name'),
      party_mobile = nullif(p_doc->>'party_mobile', ''), doc_date = coalesce((p_doc->>'doc_date')::date, doc_date),
      notes = nullif(p_doc->>'notes', ''), total = tot, valid_days = coalesce(nullif(p_doc->>'valid_days', '')::int, valid_days), updated_at = now()
    where id = did and status = 'draft' returning * into d;
    if d.id is null then raise exception 'not_found'; end if;
    delete from document_lines where document_id = d.id;
  end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    i := i + 1;
    insert into document_lines (document_id, line_no, item_code, item_name, qty, rate, rate_from_busy, discount_pct, unit, gst_rate)
    values (d.id, i, nullif(l->>'item_code', '')::int, l->>'item_name', (l->>'qty')::numeric, (l->>'rate')::numeric,
            nullif(l->>'rate_from_busy', '')::numeric, coalesce((l->>'discount_pct')::numeric, 0), nullif(l->>'unit', ''), nullif(l->>'gst_rate', '')::numeric);
  end loop;
  return jsonb_build_object('id', d.id, 'app_no', d.app_no, 'total', d.total);
end $function$;
