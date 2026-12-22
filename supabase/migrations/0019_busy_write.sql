-- Writing app bills into Busy (first: sales invoices, MS Access, test copies).
-- The queue row is 'queued' only when the shop has writing switched on (write_permission); otherwise it waits as 'held'.
alter table busy_write_queue add column if not exists picked_at timestamptz, add column if not exists done_at timestamptz, add column if not exists error text;
alter table documents add column if not exists busy_error text, add column if not exists busy_total numeric;

create or replace function public.finish_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint; k text; go boolean;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.kind not in ('invoice', 'purchase') then raise exception 'wrong_kind'; end if;
  if d.status = 'draft' then
    update documents set status = 'queued', finished_at = now(), updated_at = now() where id = p_id;
    -- only sales invoices go into Busy for now, and only where writing is on, consent is on file and nothing has paused it
    select (w.writing_on and w.consent_signed_on is not null and w.paused_reason is null and d.kind = 'invoice') into go from write_permission w where w.client_id = d.client_id;
    insert into busy_write_queue (client_id, document_id, payload, status)
      values (d.client_id, d.id, jsonb_build_object('kind', d.kind, 'app_no', d.app_no), case when coalesce(go, false) then 'queued' else 'held' end);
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
