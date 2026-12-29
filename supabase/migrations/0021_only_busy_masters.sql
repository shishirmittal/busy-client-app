-- 0021: no voucher without its masters in Busy (Shishir, 29 Dec 2026).
-- Every line of every document (quotation, invoice, purchase) must be an item of Busy's own list, and a purchase needs a supplier from Busy.
-- A customer may still be a typed name: Busy puts such a bill on the cash / UPI / card account with the name in billing details.
create or replace function app.line_needs_busy_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from documents d join busy_items i on i.company_id = d.company_id and i.client_id = d.client_id and i.code = new.item_code and not i.retired
                 where d.id = new.document_id and d.client_id = new.client_id) then
    raise exception 'item_not_in_busy: %', new.item_name using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists line_needs_busy_item on document_lines;
create trigger line_needs_busy_item before insert or update of item_code, document_id on document_lines for each row execute function app.line_needs_busy_item();

create or replace function app.party_from_busy() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.party_code is null then
    if new.kind = 'purchase' then raise exception 'supplier_not_in_busy: %', new.party_name using errcode = 'P0001'; end if;
  elsif not exists (select 1 from busy_accounts a where a.company_id = new.company_id and a.client_id = new.client_id and a.code = new.party_code) then
    raise exception 'party_not_in_busy: %', new.party_name using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists party_from_busy on documents;
create trigger party_from_busy before insert or update of party_code, company_id, kind on documents for each row execute function app.party_from_busy();
revoke all on function app.line_needs_busy_item(), app.party_from_busy() from public, anon, authenticated;

alter table busy_write_queue drop constraint if exists busy_write_queue_status_check;
alter table busy_write_queue add constraint busy_write_queue_status_check check (status in ('queued', 'sending', 'done', 'failed', 'held', 'cancelled'));
