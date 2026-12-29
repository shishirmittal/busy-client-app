-- 0022: items with tags (Shishir, 29 Dec 2026). Decided item by item, the way Busy keeps them: an item that has pieces with tag numbers
-- must be scanned (or its tag number typed) on an invoice; every other item is billed by name, alias or code. No shop setting and no pack decides it.
create index if not exists busy_pieces_item on public.busy_pieces (client_id, company_id, item_code);
create or replace function public.tagged_items(p_company uuid, p_codes int[]) returns int[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct p.item_code), '{}') from busy_pieces p
   where app.has_pack('billing') and p.client_id = app.client_id() and p.company_id = p_company and p.item_code = any(p_codes[1:50])
$$;
revoke all on function public.tagged_items(uuid, int[]) from public, anon;
grant execute on function public.tagged_items(uuid, int[]) to authenticated;

create or replace function public.finish_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint; k text; go boolean; bad text;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.kind not in ('invoice', 'purchase') then raise exception 'wrong_kind'; end if;
  -- an item Busy keeps piece by piece goes on an invoice only with its tag, one tag = one piece (Busy refuses it otherwise)
  if d.kind = 'invoice' then
    select l.item_name into bad from document_lines l where l.document_id = d.id and l.bcn is null
      and exists (select 1 from busy_pieces p where p.client_id = d.client_id and p.company_id = d.company_id and p.item_code = l.item_code) limit 1;
    if bad is not null then raise exception 'needs_tag: %', bad using errcode = 'P0001'; end if;
    select l.bcn into bad from document_lines l where l.document_id = d.id and l.bcn is not null and l.qty <> 1 limit 1;
    if bad is not null then raise exception 'one_tag_one_piece: %', bad using errcode = 'P0001'; end if;
  end if;
  select (w.writing_on and w.consent_signed_on is not null and w.paused_reason is null) into go from write_permission w where w.client_id = d.client_id;
  go := coalesce(go, false);
  if d.status = 'draft' then
    update documents set status = 'queued', finished_at = now(), updated_at = now() where id = p_id;
    insert into busy_write_queue (client_id, document_id, payload, status)
      values (d.client_id, d.id, jsonb_build_object('kind', d.kind, 'app_no', d.app_no), case when go then 'queued' else 'held' end);
  end if;
  -- a purchase that goes into Busy gets its tags from Busy, later: nothing is printed now
  if p_print is not null and jsonb_typeof(p_print) = 'object' and not (go and d.kind = 'purchase') then
    k := case d.kind when 'invoice' then 'receipt' else 'labels' end;
    insert into print_jobs (client_id, document_id, kind, payload) values (d.client_id, d.id, k, p_print) returning id into job;
  end if;
  insert into activity_log (client_id, user_id, action, details)
    values (d.client_id, app.user_id(), case d.kind when 'invoice' then 'invoice_made' else 'purchase_made' end,
            jsonb_build_object('app_no', d.app_no, 'total', d.total));
  return jsonb_build_object('ok', true, 'app_no', d.app_no, 'print_job', job, 'busy_tags', go and d.kind = 'purchase');
end $function$;
