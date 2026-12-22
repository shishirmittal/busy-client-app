-- 0015: sales invoice (Billing pack) and purchase entry with barcode tags (Barcode pack),
-- the print queue Busy Link prints from, and voucher recordings from the Busy Link recorder.
-- Nothing here writes into Busy. Writing waits until the recordings show exactly what Busy writes.

-- Which pack each kind of document needs.
create or replace function app.kind_pack(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'invoice' then 'billing' when 'purchase' then 'barcode' else 'sales' end $$;

-- Extra fields for invoices and purchases.
alter table documents add column if not exists pay_mode text;            -- cash / upi / card / credit (invoice)
alter table documents add column if not exists supplier_bill_no text;    -- purchase
alter table documents add column if not exists supplier_bill_date date;  -- purchase
alter table documents add column if not exists tax_total numeric;        -- GST inside the total (prices are tax-paid)
alter table documents add column if not exists finished_at timestamptz;  -- invoice printed / purchase saved
alter table document_lines add column if not exists p1 text;             -- brand  (Busy parameter 1)
alter table document_lines add column if not exists p2 text;             -- style  (Busy parameter 2)
alter table document_lines add column if not exists p3 text;             -- design (Busy parameter 3)
alter table document_lines add column if not exists tag_price numeric;   -- price printed on the tag
alter table document_lines add column if not exists labels int;          -- how many tags to print
alter table document_lines add column if not exists bcn text;            -- Busy's barcode no., once known

-- Kind-aware access: quotations / orders need Sales, invoices Billing, purchases Barcode.
alter policy sales_pack on documents
  using (client_id = (select app.client_id()) and (select app.has_pack(app.kind_pack(kind))))
  with check (client_id = (select app.client_id()) and (select app.has_pack(app.kind_pack(kind))) and status = any (array['draft', 'cancelled']));
alter policy sales_pack on document_lines
  using (client_id = (select app.client_id()) and exists (select 1 from documents d where d.id = document_id and app.has_pack(app.kind_pack(d.kind))))
  with check (client_id = (select app.client_id()) and exists (select 1 from documents d where d.id = document_id and app.has_pack(app.kind_pack(d.kind))));

-- App's own numbers per kind: Q/2627/0001, SO/…, INV/…, PUR/…
create or replace function public.next_doc_no(p_kind text, p_date date) returns text
language plpgsql security definer set search_path to 'public' as $function$
declare cid uuid := app.client_id(); fy text; n int;
begin
  if cid is null or not app.has_pack(app.kind_pack(p_kind)) then raise exception 'not allowed' using errcode = '42501'; end if;
  fy := case when extract(month from p_date) >= 4 then to_char(p_date, 'YY') || to_char(p_date + interval '1 year', 'YY')
             else to_char(p_date - interval '1 year', 'YY') || to_char(p_date, 'YY') end;
  perform pg_advisory_xact_lock(hashtext(cid::text || p_kind));
  select coalesce(max(nullif(split_part(app_no, '/', 3), '')::int), 0) + 1 into n
    from documents where client_id = cid and kind = p_kind and split_part(app_no, '/', 2) = fy;
  return (case p_kind when 'quotation' then 'Q' when 'invoice' then 'INV' when 'purchase' then 'PUR' else 'SO' end)
         || '/' || fy || '/' || lpad(n::text, 4, '0');
end $function$;

-- After save_document: the invoice / purchase fields it doesn't know about.
create or replace function public.save_doc_extra(p_id uuid, p_doc jsonb, p_lines jsonb) returns jsonb
language plpgsql set search_path to 'public' as $function$
declare d documents; l jsonb; i int := 0; tax numeric := 0;
begin
  select * into d from documents where id = p_id and status = 'draft';
  if d.id is null then raise exception 'not_found'; end if;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    i := i + 1;
    update document_lines set p1 = nullif(l->>'p1', ''), p2 = nullif(l->>'p2', ''), p3 = nullif(l->>'p3', ''),
      tag_price = nullif(l->>'tag_price', '')::numeric, labels = nullif(l->>'labels', '')::int, bcn = nullif(l->>'bcn', '')
    where document_id = p_id and line_no = i;
  end loop;
  select coalesce(sum(round(qty * rate * (1 - discount_pct / 100), 0) * coalesce(gst_rate, 0) / (100 + coalesce(gst_rate, 0))), 0)
    into tax from document_lines where document_id = p_id;
  update documents set pay_mode = nullif(p_doc->>'pay_mode', ''), supplier_bill_no = nullif(p_doc->>'supplier_bill_no', ''),
    supplier_bill_date = nullif(p_doc->>'supplier_bill_date', '')::date, tax_total = round(tax, 2)
  where id = p_id;
  return jsonb_build_object('id', p_id, 'tax_total', round(tax, 2));
end $function$;

-- What the printer needs, set by the client's owner (Busy Link fills the printer names on the PC itself).
create table if not exists print_jobs (
  id bigint generated always as identity primary key,
  client_id uuid not null references clients(id) default app.client_id(),
  document_id uuid references documents(id),
  kind text not null check (kind in ('receipt', 'labels')),
  payload jsonb not null,                       -- receipt: shop + doc + lines; labels: [{bcn, name, p1, p2, p3, price, count}]
  status text not null default 'queued' check (status in ('queued', 'printing', 'done', 'failed', 'cancelled')),
  error text,
  made_by uuid references users(id) default app.user_id(),
  created_at timestamptz not null default now(),
  picked_at timestamptz,
  done_at timestamptz
);
create index if not exists print_jobs_queue on print_jobs (client_id, status, id);
alter table print_jobs enable row level security;
create policy print_jobs_read on print_jobs for select
  using (client_id = (select app.client_id()) and (made_by = (select app.user_id()) or (select app.is_owner())));

-- Finish an invoice / purchase: lock it, number already given, queue the print. The phone calls this once.
create or replace function public.finish_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint; k text;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.kind not in ('invoice', 'purchase') then raise exception 'wrong_kind'; end if;
  if d.status = 'draft' then
    update documents set status = 'queued', finished_at = now(), updated_at = now() where id = p_id;
    insert into busy_write_queue (client_id, document_id, payload, status)
      values (d.client_id, d.id, jsonb_build_object('kind', d.kind, 'app_no', d.app_no), 'held');  -- held: writing into Busy is not built yet
  end if;
  if p_print is not null and jsonb_typeof(p_print) = 'object' then
    k := case d.kind when 'invoice' then 'receipt' else 'labels' end;
    insert into print_jobs (client_id, document_id, kind, payload) values (d.client_id, d.id, k, p_print) returning id into job;
  end if;
  insert into activity_log (client_id, user_id, action, details)
    values (d.client_id, app.user_id(), case d.kind when 'invoice' then 'invoice_made' else 'purchase_made' end,
            jsonb_build_object('app_no', d.app_no, 'total', d.total));
  return jsonb_build_object('ok', true, 'app_no', d.app_no, 'print_job', job);
end $function$;

-- Print again (any finished invoice / purchase of this shop).
create or replace function public.reprint_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) or d.kind not in ('invoice', 'purchase') then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into print_jobs (client_id, document_id, kind, payload)
    values (d.client_id, d.id, case d.kind when 'invoice' then 'receipt' else 'labels' end, p_print) returning id into job;
  return jsonb_build_object('ok', true, 'print_job', job);
end $function$;

create or replace function public.print_status(p_job bigint) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select jsonb_build_object('status', status, 'error', error, 'done_at', done_at,
     'tool_seen', (select max(last_seen) from tool_installs t where t.client_id = j.client_id))
   from print_jobs j where j.id = p_job and j.client_id = app.client_id()), jsonb_build_object('status', 'unknown')) $$;

-- Voucher recordings from the Busy Link recorder: what Busy changed in its tables when one voucher was saved.
-- Only the service (Busy Link's server door and the control panel) reads these.
create table if not exists voucher_recordings (
  id bigint generated always as identity primary key,
  client_id uuid not null references clients(id),
  company_id uuid references client_busy_companies(id),
  label text not null,
  pc text,
  started_at timestamptz,
  stopped_at timestamptz,
  summary jsonb,          -- [{file, table, added, removed}]
  tables jsonb,           -- full rows added / removed per table
  created_at timestamptz not null default now()
);
alter table voucher_recordings enable row level security;

grant execute on function public.save_doc_extra(uuid, jsonb, jsonb), public.finish_document(uuid, jsonb),
  public.reprint_document(uuid, jsonb), public.print_status(bigint) to authenticated;

-- (applied as its own step "documents_kinds")
alter table documents drop constraint documents_kind_check;
alter table documents add constraint documents_kind_check check (kind = any (array['quotation', 'sales_order', 'invoice', 'purchase']));
-- Test shops Roopvarsha and Demo Electricals got the Billing pack switched on (20 Dec 2026) for testing.
