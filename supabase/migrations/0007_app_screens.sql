-- 0007: what the phone app's Customers, Follow-ups and Quotation screens need.
-- Shop users may read their own shop's Busy company rows (party_ledger reads the year from here).
create policy own_client_read on client_busy_companies for select
  using (client_id = app.client_id() and app.has_pack('base'));

-- Rows the app writes carry the shop and the person from the sign-in, never from the phone.
alter table documents alter column client_id set default app.client_id();
alter table documents alter column made_by set default app.user_id();
alter table document_lines alter column client_id set default app.client_id();
alter table followups alter column client_id set default app.client_id();
alter table followups alter column by_user set default app.user_id();

-- Save a quotation (new or edited) with its lines in one go. Runs as the caller, so RLS still decides.
create or replace function save_document(p_doc jsonb, p_lines jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare d documents; did uuid := nullif(p_doc->>'id', '')::uuid; tot numeric := 0; l jsonb; i int := 0;
begin
  if app.client_id() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p_lines, '[]')) = 0 then raise exception 'no_lines'; end if;
  if coalesce(trim(p_doc->>'party_name'), '') = '' then raise exception 'no_party'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    tot := tot + round((l->>'qty')::numeric * (l->>'rate')::numeric * (1 - coalesce((l->>'discount_pct')::numeric, 0) / 100), 2);
  end loop;
  if did is null then
    insert into documents (company_id, kind, party_code, party_name, party_mobile, doc_date, app_no, notes, total)
    values (nullif(p_doc->>'company_id', '')::uuid, coalesce(p_doc->>'kind', 'quotation'), nullif(p_doc->>'party_code', '')::int,
            trim(p_doc->>'party_name'), nullif(p_doc->>'party_mobile', ''), coalesce((p_doc->>'doc_date')::date, current_date),
            next_doc_no(coalesce(p_doc->>'kind', 'quotation'), coalesce((p_doc->>'doc_date')::date, current_date)),
            nullif(p_doc->>'notes', ''), tot)
    returning * into d;
  else
    update documents set party_code = nullif(p_doc->>'party_code', '')::int, party_name = trim(p_doc->>'party_name'),
      party_mobile = nullif(p_doc->>'party_mobile', ''), doc_date = coalesce((p_doc->>'doc_date')::date, doc_date),
      notes = nullif(p_doc->>'notes', ''), total = tot, updated_at = now()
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
end $$;
grant execute on function save_document(jsonb, jsonb) to authenticated;

-- Last rate this customer was billed for an item (else any customer), for the Rate step.
create or replace function last_sale_rate(p_company uuid, p_item int, p_party int default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select coalesce((
    select jsonb_build_object('rate', l.rate, 'disc', l.discount_pct, 'date', v.vch_date, 'mine', v.party_code = p_party)
      from busy_voucher_lines l join busy_vouchers v on v.company_id = l.company_id and v.fy = l.fy and v.vch_code = l.vch_code
     where l.company_id = p_company and l.item_code = p_item and v.vch_type = 9 and not coalesce(v.cancelled, false) and l.rate > 0
     order by (v.party_code = p_party) desc nulls last, v.vch_date desc, v.vch_code desc limit 1), '{}'::jsonb)
$$;
grant execute on function last_sale_rate(uuid, int, int) to authenticated;

-- Which packs the signed-in person can use right now (the phone hides screens they can't open).
create or replace function my_packs() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(cp.pack order by cp.pack), '{}') from client_packs cp
   where cp.client_id = app.client_id() and cp.enabled and app.has_pack(cp.pack)
$$;
revoke all on function my_packs() from public, anon;
grant execute on function my_packs() to authenticated;

-- Applied 18 Dec 2026 as a second step: phones may read the table (rows still limited by own_client_read).
grant select on public.client_busy_companies to authenticated;
