-- Purchases from the app into Busy. Tags carry Busy's own numbers, so they exist only after Busy Link has written the purchase.
-- They wait as 'held' print jobs; staff print them all together (print_held_tags), one separator label before each purchase.
do $$ declare n text; begin
  select conname into n from pg_constraint where conrelid = 'print_jobs'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%';
  if n is not null then execute format('alter table print_jobs drop constraint %I', n); end if;
  alter table print_jobs add constraint print_jobs_status_check check (status in ('queued', 'printing', 'done', 'failed', 'cancelled', 'held'));
end $$;

create or replace function public.finish_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint; k text; go boolean;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.kind not in ('invoice', 'purchase') then raise exception 'wrong_kind'; end if;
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

-- Print again. A purchase written into Busy always prints Busy's tags (what the phone sends is ignored);
-- a purchase still on its way to Busy has no tags yet.
create or replace function public.reprint_document(p_id uuid, p_print jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare d documents; job bigint; held print_jobs; waiting boolean;
begin
  select * into d from documents where id = p_id and client_id = app.client_id();
  if d.id is null or not app.has_pack(app.kind_pack(d.kind)) or d.kind not in ('invoice', 'purchase') then raise exception 'not allowed' using errcode = '42501'; end if;
  if d.kind = 'purchase' then
    select * into held from print_jobs where document_id = d.id and client_id = d.client_id and kind = 'labels' and payload->>'busy' = 'true' order by id limit 1;
    if held.id is not null then
      if held.status = 'held' then update print_jobs set status = 'queued', created_at = now(), made_by = app.user_id() where id = held.id; return jsonb_build_object('ok', true, 'print_job', held.id); end if;
      insert into print_jobs (client_id, document_id, kind, payload, made_by) values (d.client_id, d.id, 'labels', held.payload, app.user_id()) returning id into job;
      return jsonb_build_object('ok', true, 'print_job', job);
    end if;
    select exists (select 1 from busy_write_queue q where q.document_id = d.id and q.status in ('queued', 'sending', 'failed')) into waiting;
    if waiting then raise exception 'tags_after_busy'; end if;
  end if;
  insert into print_jobs (client_id, document_id, kind, payload)
    values (d.client_id, d.id, case d.kind when 'invoice' then 'receipt' else 'labels' end, p_print) returning id into job;
  return jsonb_build_object('ok', true, 'print_job', job);
end $function$;

-- Tags waiting to be printed (purchases already in Busy).
create or replace function public.held_tags() returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select case when app.has_pack(app.kind_pack('purchase')) then
    coalesce((select jsonb_build_object('purchases', count(*), 'tags', coalesce(sum((j.payload->>'tags')::int), 0),
        'list', jsonb_agg(jsonb_build_object('app_no', d.app_no, 'busy_no', d.busy_vch_no, 'party', d.party_name, 'tags', (j.payload->>'tags')::int) order by j.id))
      from print_jobs j join documents d on d.id = j.document_id
      where j.client_id = app.client_id() and j.kind = 'labels' and j.status = 'held'), jsonb_build_object('purchases', 0, 'tags', 0))
    else jsonb_build_object('purchases', 0, 'tags', 0) end $function$;

-- Print all waiting tags, oldest purchase first.
create or replace function public.print_held_tags() returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  if not app.has_pack(app.kind_pack('purchase')) then raise exception 'not allowed' using errcode = '42501'; end if;
  update print_jobs set status = 'queued', created_at = now(), made_by = app.user_id() where client_id = app.client_id() and kind = 'labels' and status = 'held';
  get diagnostics n = row_count;
  insert into activity_log (client_id, user_id, action, details) values (app.client_id(), app.user_id(), 'tags_printed', jsonb_build_object('purchases', n));
  return jsonb_build_object('ok', true, 'purchases', n);
end $function$;
revoke all on function public.held_tags() from public, anon; grant execute on function public.held_tags() to authenticated;
revoke all on function public.print_held_tags() from public, anon; grant execute on function public.print_held_tags() to authenticated;
