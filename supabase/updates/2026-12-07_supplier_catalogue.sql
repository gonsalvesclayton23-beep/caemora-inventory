-- Update for the live project (7 Dec 2026): SUP-13 the supplier catalogue (Suppliers tab): supplier IDs, Manufacturer and
-- Courier types, address/contacts/specialities/lead time and other details, paperwork with an expiry date.
-- Run AFTER 2026-12-06b_suppliers_and_box_deletion.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'column "code" of relation "vendors" already exists', it has already been applied: nothing to do.
-- Nothing already entered changes (existing suppliers get IDs SUP0001… in the order they were added).

-- SUP-13: the supplier catalogue. Suppliers get their own menu tab, like Products: each has a supplier ID (SUP0001…), a type
-- (manufacturer, supplier, courier, Indian partner, Alibaba seller, other), address and contacts, tax and company numbers,
-- what they specialise in, lead time, payment terms, minimum order and the courier they use; and their paperwork
-- (contracts, rate cards, certificates…) as uploaded files with an optional expiry date. Admins and the India team add
-- suppliers (with all their details) and upload paperwork; only admins edit a supplier or delete a document.

-- ---------------------------------------------------------------- types
alter type vendor_kind add value if not exists 'manufacturer';
alter type vendor_kind add value if not exists 'courier';

-- ---------------------------------------------------------------- details
alter table vendors
  add column code              text unique,
  add column contact_name      text,
  add column phone             text,
  add column email             text check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  add column website           text,
  add column address           text,
  add column city              text,
  add column postcode          text,
  add column tax_no            text,                       -- GST number (India) or VAT number
  add column company_no        text,                       -- company registration number
  add column specialities      text,                       -- what they specialise in
  add column lead_time_days    int check (lead_time_days between 0 and 365),
  add column payment_terms     text,
  add column min_order         text,
  add column courier_vendor_id bigint references vendors (id),
  add column created_at        timestamptz not null default now();

-- supplier IDs in the order the suppliers were added; new ones carry on from there
create sequence vendor_code_seq;
update vendors v set code = x.code
  from (select id, 'SUP' || lpad((row_number() over (order by id))::text, 4, '0') as code from vendors) x
 where x.id = v.id;
select setval('vendor_code_seq', greatest((select count(*) from vendors), 1), (select count(*) from vendors) > 0);
alter table vendors alter column code set default ('SUP' || lpad(nextval('vendor_code_seq')::text, 4, '0')),
                    alter column code set not null;

-- the supplier ID never changes; a supplier can't be its own courier
create function vendor_keep_code() returns trigger language plpgsql as $$
begin
  new.code := old.code;
  if new.courier_vendor_id = new.id then raise exception 'A supplier can''t be its own courier.' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger a_vendor_keep_code before update on vendors for each row execute function vendor_keep_code();

-- ---------------------------------------------------------------- paperwork
create table supplier_documents (
  id           bigint generated always as identity primary key,
  vendor_id    bigint not null references vendors (id) on delete cascade,
  doc_type     text not null check (doc_type in ('contract', 'rate_card', 'price_list', 'certificate', 'tax', 'bank', 'other')),
  title        text not null check (btrim(title) <> ''),
  valid_until  date,
  storage_path text not null unique,                    -- in the private "invoices" bucket, under suppliers/
  file_name    text,
  notes        text,
  uploaded_by  uuid references auth.users (id) default auth.uid(),
  uploaded_at  timestamptz not null default now()
);
create index on supplier_documents (vendor_id);
alter table supplier_documents enable row level security;
create policy read_all on supplier_documents for select to authenticated using (is_active_user());
create policy staff_insert on supplier_documents for insert to authenticated with check (is_staff());
create policy admin_update on supplier_documents for update to authenticated using (is_admin()) with check (is_admin());
create policy admin_delete on supplier_documents for delete to authenticated using (is_admin());
grant select, insert, update, delete on supplier_documents to authenticated;
create trigger z_audit after insert or update or delete on supplier_documents for each row execute function write_audit();

create view v_supplier_documents with (security_invoker = true) as
select d.*, person_name(d.uploaded_by) as uploaded_by_name,
       case when d.valid_until is null then null
            when d.valid_until < london_today() then 'expired'
            when d.valid_until <= london_today() + 30 then 'expiring' else 'valid' end as expiry
  from supplier_documents d;
grant select on v_supplier_documents to authenticated;

-- ---------------------------------------------------------------- what we buy from each supplier
create view v_supplier_products with (security_invoker = true) as
select pl.vendor_id, pl.product_id, p.name as product_name, pl.currency,
       count(*)::int as lines, sum(pl.qty)::int as units,
       min(coalesce(pl.invoice_date, pl.period_month)) as first_date, max(coalesce(pl.invoice_date, pl.period_month)) as last_date,
       (array_agg(pl.unit_price order by coalesce(pl.invoice_date, pl.period_month) desc, pl.id desc))[1] as last_price,
       (array_agg(pl.courier_per_unit order by coalesce(pl.invoice_date, pl.period_month) desc, pl.id desc))[1] as last_courier,
       sum(pl.line_total) as spend
  from purchase_lines pl join products p on p.id = pl.product_id
 group by pl.vendor_id, pl.product_id, p.name, pl.currency;
grant select on v_supplier_products to authenticated;
