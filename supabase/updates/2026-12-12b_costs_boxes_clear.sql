-- ============================================================================================================
-- 12 Dec 2026 (second update that day) — product cost and courier, other SKUs, Closed boxes, one box name a month,
-- and a fresh start for purchases.
-- Paste the whole file into the Supabase SQL editor and press Run. Run it once, after 2026-12-12_catalogue_sheet.sql.
-- What it does:
--   * PRD-16: each catalogue product gets its agreed product cost and courier per unit from the sheet; a purchase priced
--     above the agreed cost is flagged "Price above agreed cost" (a to-do), as courier above the rate card already is.
--   * PRD-17: products can hold other platforms' SKUs (eBay, Etsy, Shopify, …).
--   * SHP-11: boxes can be Closed. SHP-10: a box name can be used once a month, across all companies.
--   * PUR-10: DELETES every purchase, box, payment, credit note and courier bill, and the to-dos raised from them,
--     so you can enter them again from scratch. Copies are kept first in the *_backup_20261212 tables.
--     The products catalogue and Product margins are not touched.
-- ============================================================================================================

-- 12 Dec 2026 (second batch): PRD-16, PRD-17, SHP-10, SHP-11, PUR-10.
-- * PRD-16: every product has an agreed product cost and courier per unit (with currency), entered when it is created.
--   The sheet's figures are copied onto the catalogue products. A purchase above the agreed price is flagged (as courier is).
-- * PRD-17: other platforms' SKUs on a product (eBay, Etsy, Shopify, …).
-- * SHP-11: a box can be Closed (finished). It still counts as received.
-- * SHP-10: a box name can be used once a month, across all companies.
-- * PUR-10: clear_purchase_history() deletes every purchase, box, payment and credit note (and the cases raised from them),
--   so new data can be entered from scratch. Run once from the SQL editor (the update file keeps backup copies first).

-- ---------------------------------------------------------------- SHP-11
alter type shipment_status add value if not exists 'closed';
create or replace function sync_item_stock(p_item bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i record; target integer; had integer; delta integer;
begin
  select si.id, si.qty, si.short_qty, si.defective_qty, si.shipment_id, pl.product_id, s.destination, s.status, s.received_on
    into i from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id join shipments s on s.id = si.shipment_id
   where si.id = p_item;
  if not found then return; end if;
  target := case when i.destination = 'home' and i.status::text in ('received', 'received_partial', 'closed')
                 then greatest(i.qty - i.short_qty - i.defective_qty, 0) else 0 end;
  select credited into had from stock_credits where shipment_item_id = p_item;
  delta := target - coalesce(had, 0);
  if delta = 0 then return; end if;
  insert into stock_events (product_id, kind, qty, shipment_id, shipment_item_id, event_date)
  values (i.product_id, case when coalesce(had, 0) = 0 and delta > 0 then 'delivery' else 'delivery_correction' end, delta,
          i.shipment_id, p_item, coalesce(i.received_on, london_today()));
  insert into stock_credits (shipment_item_id, credited) values (p_item, target)
  on conflict (shipment_item_id) do update set credited = excluded.credited;
  perform refresh_reorder_flag(i.product_id);
end $$;

-- ---------------------------------------------------------------- PRD-16
-- the catalogue products take their margin line's cost and courier (the sheet's) as their agreed figures
update products p set agreed_unit_price = m.product_cost, agreed_price_currency = m.product_cost_currency,
       agreed_courier_per_unit = m.courier_cost, agreed_courier_currency = m.courier_currency, agreed_courier_from = null
  from margin_products m
 where m.product_id = p.id and p.active and p.agreed_unit_price is null;

insert into case_rules (rule, label, creates_case, assign_to, staff_ok)
values ('price_above_agreed', 'Price above agreed cost', true, 'entered_by', true) on conflict (rule) do nothing;
create or replace function refresh_line_flags(p_line_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  l        record;
  prev     record;
  pct      numeric := setting_num('price_change_pct', 5);
  c_pct    numeric := setting_num('courier_change_pct', 0);
  tol      numeric := setting_num('rate_card_tolerance_pct', 0);
  low_inr  numeric := setting_num('suspect_inr_price_below', 20);
  t        text := 'purchase_lines';
begin
  select pl.*, p.name as product_name, p.agreed_courier_per_unit, p.agreed_courier_currency, p.agreed_courier_from,
         p.agreed_unit_price, p.agreed_price_currency
    into l
    from purchase_lines pl join products p on p.id = pl.product_id
   where pl.id = p_line_id;

  if not found then
    update flags set status = 'resolved', resolved_at = now(), resolution_note = 'Line deleted'
     where entity_type = t and entity_id = p_line_id and status <> 'resolved' and rule <> 'settled_month_edit';
    return;
  end if;

  -- the most recent purchase of the same product, in the same currency, in an earlier month
  select unit_price, courier_per_unit, period_month into prev
    from purchase_lines
   where product_id = l.product_id and currency = l.currency and period_month < l.period_month
     and unit_price is not null
   order by period_month desc, id desc
   limit 1;

  perform set_flag('price_change', 'warning', t, l.id, l.period_month, l.company_code,
    prev.unit_price is not null and l.unit_price is not null and prev.unit_price > 0
      and abs(l.unit_price - prev.unit_price) / prev.unit_price * 100 > pct,
    format('%s: price %s → %s (vs %s)', l.product_name, fmt_money(prev.unit_price, l.currency),
           fmt_money(l.unit_price, l.currency), to_char(prev.period_month, 'Mon YY')),
    jsonb_build_object('previous', prev.unit_price, 'current', l.unit_price, 'previous_month', prev.period_month));

  perform set_flag('courier_change', 'warning', t, l.id, l.period_month, l.company_code,
    prev.courier_per_unit is not null and prev.courier_per_unit <> l.courier_per_unit
      and (prev.courier_per_unit = 0
           or abs(l.courier_per_unit - prev.courier_per_unit) / prev.courier_per_unit * 100 > c_pct),
    format('%s: courier/unit %s → %s (vs %s)', l.product_name, fmt_money(prev.courier_per_unit, l.currency),
           fmt_money(l.courier_per_unit, l.currency), to_char(prev.period_month, 'Mon YY')),
    jsonb_build_object('previous', prev.courier_per_unit, 'current', l.courier_per_unit,
                       'previous_month', prev.period_month));

  perform set_flag('courier_above_price', 'warning', t, l.id, l.period_month, l.company_code,
    l.unit_price is not null and l.courier_per_unit > l.unit_price,
    format('%s: courier/unit %s is more than the product price %s', l.product_name,
           fmt_money(l.courier_per_unit, l.currency), fmt_money(l.unit_price, l.currency)));

  perform set_flag('courier_above_rate_card', 'critical', t, l.id, l.period_month, l.company_code,
    l.agreed_courier_per_unit is not null and l.agreed_courier_currency = l.currency
      and l.period_month >= coalesce(l.agreed_courier_from, '-infinity'::date)
      and l.courier_per_unit > l.agreed_courier_per_unit * (1 + tol / 100),
    format('%s: courier/unit %s is above the agreed %s', l.product_name,
           fmt_money(l.courier_per_unit, l.currency), fmt_money(l.agreed_courier_per_unit, l.currency)),
    jsonb_build_object('agreed', l.agreed_courier_per_unit, 'charged', l.courier_per_unit,
                       'excess_total', (l.courier_per_unit - l.agreed_courier_per_unit) * l.qty));

  -- PRD-16 AC4: the price per unit is above the product's agreed cost
  perform set_flag('price_above_agreed', 'critical', t, l.id, l.period_month, l.company_code,
    l.agreed_unit_price is not null and l.agreed_price_currency = l.currency and l.unit_price is not null
      and l.unit_price > l.agreed_unit_price * (1 + tol / 100),
    format('%s: price/unit %s is above the agreed %s', l.product_name,
           fmt_money(l.unit_price, l.currency), fmt_money(l.agreed_unit_price, l.currency)),
    jsonb_build_object('agreed', l.agreed_unit_price, 'charged', l.unit_price,
                       'excess_total', (l.unit_price - l.agreed_unit_price) * l.qty));

  perform set_flag('missing_invoice_no', 'warning', t, l.id, l.period_month, l.company_code,
    l.category = 'stock' and nullif(trim(coalesce(l.invoice_no, '')), '') is null,
    format('%s: no invoice number', l.product_name));

  perform set_flag('blank_price', 'critical', t, l.id, l.period_month, l.company_code,
    l.unit_price is null or l.unit_price = 0,
    format('%s: unit price is blank', l.product_name));

  perform set_flag('suspect_currency', 'warning', t, l.id, l.period_month, l.company_code,
    l.currency = 'INR' and l.unit_price > 0 and l.unit_price < low_inr,
    format('%s: ₹%s per unit looks like a £ price', l.product_name, l.unit_price));

  perform set_flag('receipt_discrepancy', 'info', t, l.id, l.period_month, l.company_code,
    (l.defective_qty + l.short_qty) > 0 and nullif(trim(coalesce(l.remarks, '') || coalesce(l.remarks_2, '')), '') is null,
    format('%s: %s defective, %s short, no remark', l.product_name, l.defective_qty, l.short_qty));

  perform set_flag('missing_invoice_date', 'warning', t, l.id, l.period_month, l.company_code,
    l.category = 'stock' and l.invoice_date is null,
    format('%s: no invoice date', l.product_name));
end $$;

create or replace function import_catalogue(p_company text, p_rows jsonb, p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; pid bigint; mid bigint; lid bigint; n_new int := 0; n_matched int := 0; n_listings int := 0; n_off int := 0; n_margin_del int := 0;
        top int; vat numeric;
begin
  if not is_system() then raise exception 'The catalogue is loaded from the database (SQL editor) only.' using errcode = 'P0001'; end if;
  if not exists (select 1 from companies where code = p_company) then raise exception 'Unknown company %', p_company using errcode = 'P0001'; end if;
  select default_vat_pct into vat from companies where code = p_company;
  create temp table if not exists _imp (cid text primary key, product_id bigint not null) on commit drop;
  truncate _imp;

  for r in select x from jsonb_array_elements(p_rows) x order by x ->> 'cid' loop
    if coalesce(btrim(r ->> 'cid'), '') = '' or coalesce(btrim(r ->> 'child'), '') = '' then
      raise exception 'Every row needs a CID and a child name: %', r using errcode = 'P0001';
    end if;
    select product_id into pid from _imp where cid = r ->> 'cid';
    if pid is null then
      -- the same product: its FNSKU, ASIN, then the same name (not one already taken by another row). Not the CAE ID: the
      -- IDs the app gave before the sheet are not the sheet's (the app's CAE0005 is a different product from the sheet's CAE-00005).
      select coalesce(
        (select l.product_id from listings l where nullif(r ->> 'fnsku', '') is not null and upper(l.fnsku) = upper(r ->> 'fnsku')
            and l.product_id not in (select product_id from _imp) order by l.id limit 1),
        (select l.product_id from listings l where nullif(r ->> 'asin', '') is not null and upper(l.asin) = upper(r ->> 'asin')
            and l.product_id not in (select product_id from _imp) order by l.id limit 1),
        (select p.id from products p where product_key(p.name) = product_key(r ->> 'child')
            and p.id not in (select product_id from _imp) order by p.active desc, p.id limit 1)) into pid;
      if pid is null then
        insert into products (name, parent_name) values (btrim(r ->> 'child'), nullif(btrim(r ->> 'parent'), '')) returning id into pid;
        n_new := n_new + 1;
      else
        n_matched := n_matched + 1;
      end if;
      -- another product holding this CAE ID (one the app numbered before the sheet) gives it up: it becomes OLD-CAE-00005
      update products set cae_code = 'OLD-' || cae_code || case when exists (select 1 from products o where o.cae_code = 'OLD-' || products.cae_code) then '-' || id else '' end
       where cae_code = r ->> 'cid' and id <> pid;
      -- and so does a margin line holding it that belongs to another product (or to none)
      update margin_products set cae_code = 'OLD-' || cae_code || '-' || id where cae_code = r ->> 'cid' and product_id is distinct from pid;
      update products set cae_code = r ->> 'cid', name = btrim(r ->> 'child'), parent_name = nullif(btrim(r ->> 'parent'), ''), active = true,
             -- PRD-16: the sheet's cost and courier per unit are the product's agreed figures
             agreed_unit_price = (r ->> 'product_cost')::numeric, agreed_price_currency = (r ->> 'product_cost_currency')::currency_code,
             agreed_courier_per_unit = (r ->> 'courier_cost')::numeric, agreed_courier_currency = (r ->> 'courier_currency')::currency_code,
             agreed_courier_from = null
       where id = pid;
      insert into _imp values (r ->> 'cid', pid);

      -- PRD-14 AC3: the margin line (Amazon FBA for this company)
      select id into mid from margin_products where product_id = pid;
      if mid is null then
        insert into margin_products (product_id, name, asin, fnsku, product_cost, product_cost_currency, courier_cost, courier_currency, fx_rate, fx_source, fx_rate_date)
        values (pid, btrim(r ->> 'child'), nullif(r ->> 'asin', ''), nullif(r ->> 'fnsku', ''),
                (r ->> 'product_cost')::numeric, (r ->> 'product_cost_currency')::currency_code, (r ->> 'courier_cost')::numeric,
                (r ->> 'courier_currency')::currency_code, (r ->> 'fx_rate')::numeric, 'manual', nullif(r ->> 'fx_rate_date', '')::date)
        returning id into mid;
      else
        update margin_products set name = btrim(r ->> 'child'), asin = nullif(r ->> 'asin', ''), fnsku = nullif(r ->> 'fnsku', ''),
               product_cost = (r ->> 'product_cost')::numeric, product_cost_currency = (r ->> 'product_cost_currency')::currency_code,
               courier_cost = (r ->> 'courier_cost')::numeric, courier_currency = (r ->> 'courier_currency')::currency_code,
               fx_rate = (r ->> 'fx_rate')::numeric, fx_source = 'manual', fx_rate_date = nullif(r ->> 'fx_rate_date', '')::date
         where id = mid;
      end if;
      update margin_products set cae_code = r ->> 'cid' where id = mid;
      if p_replace then delete from margin_lines where margin_product_id = mid and channel <> 'AMAZON'; end if;
      if exists (select 1 from margin_lines where margin_product_id = mid and channel = 'AMAZON') then
        update margin_lines set company_code = p_company, selling_price = (r ->> 'selling_price')::numeric, referral_pct = (r ->> 'referral_pct')::numeric,
               fba_fee = (r ->> 'fba_fee')::numeric, promo_per_unit = (r ->> 'promo')::numeric, hidden = false, listing_status = 'listed',
               tax_override_pct = case when coalesce((r ->> 'tax_pct')::numeric, vat) = vat then null else (r ->> 'tax_pct')::numeric end
         where margin_product_id = mid and channel = 'AMAZON';
      else
        insert into margin_lines (margin_product_id, channel, company_code, selling_price, referral_pct, fba_fee, promo_per_unit, tax_override_pct)
        values (mid, 'AMAZON', p_company, (r ->> 'selling_price')::numeric, (r ->> 'referral_pct')::numeric, (r ->> 'fba_fee')::numeric,
                (r ->> 'promo')::numeric, case when coalesce((r ->> 'tax_pct')::numeric, vat) = vat then null else (r ->> 'tax_pct')::numeric end);
      end if;
    end if;

    -- PRD-14 AC2: this row's Amazon listing for the company (a product can have several)
    lid := null;
    if nullif(r ->> 'fnsku', '') is not null then
      select id into lid from listings where company_code = p_company and upper(fnsku) = upper(r ->> 'fnsku');
    elsif nullif(r ->> 'asin', '') is not null then
      select id into lid from listings where company_code = p_company and product_id = pid and upper(asin) = upper(r ->> 'asin') and fnsku is null limit 1;
    end if;
    if lid is null then
      insert into listings (product_id, company_code, channel, asin, fnsku, sku)
      values (pid, p_company, 'FBA', nullif(r ->> 'asin', ''), nullif(upper(r ->> 'fnsku'), ''), nullif(r ->> 'sku', ''));
    else
      update listings set product_id = pid, asin = nullif(r ->> 'asin', ''), sku = nullif(r ->> 'sku', ''), active = true where id = lid;
    end if;
    n_listings := n_listings + 1;
  end loop;

  if p_replace then
    -- PRD-14 AC4: everything else leaves the catalogue (kept for history) and its margin lines go
    update products set active = false where active and id not in (select product_id from _imp);
    get diagnostics n_off = row_count;
    -- their old CAE IDs move aside (OLD-CAE-00123) so new products can continue straight after the sheet's numbers
    update products set cae_code = 'OLD-' || cae_code || case when exists (select 1 from products o where o.cae_code = 'OLD-' || products.cae_code) then '-' || id else '' end
     where id not in (select product_id from _imp) and cae_code like 'CAE%';
    delete from margin_products where product_id is null or product_id not in (select product_id from _imp);
    get diagnostics n_margin_del = row_count;
  end if;

  -- new products continue after the highest CAE-00000 ID
  select max(cae_number(cae_code)) into top from products where cae_code ~ '^CAE-[0-9]{5,}$';
  if top is not null then perform setval('margin_cae_seq', top, true); end if;

  return jsonb_build_object('matched', n_matched, 'added', n_new, 'listings', n_listings, 'switched_off', n_off, 'margin_lines_removed', n_margin_del,
                            'next_id', next_cae_code());
end $$;
revoke all on function import_catalogue(text, jsonb, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- PRD-17
create table product_skus (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references products (id) on delete cascade,
  platform    text not null check (length(btrim(platform)) between 1 and 40),
  sku         text not null check (length(btrim(sku)) between 1 and 80),
  created_at  timestamptz not null default now(),
  unique (product_id, platform)
);
alter table product_skus enable row level security;
create policy read_all on product_skus for select to authenticated using (is_active_user());
create policy write_staff on product_skus for insert to authenticated with check (is_admin() or is_staff());
create policy update_admin on product_skus for update to authenticated using (is_admin()) with check (is_admin());
create policy delete_admin on product_skus for delete to authenticated using (is_admin());
grant select, insert, update, delete on product_skus to authenticated;

-- ---------------------------------------------------------------- SHP-10
create or replace function box_name_unique() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(coalesce(new.box_no, '')), '') is null or is_importing() then return new; end if;
  if exists (select 1 from shipments s where s.id <> coalesce(new.id, -1) and s.period_month = new.period_month
               and lower(btrim(s.box_no)) = lower(btrim(new.box_no))) then
    raise exception 'Box % already exists for %. Each box needs its own name in a month.', btrim(new.box_no), to_char(new.period_month, 'Mon YYYY')
      using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger box_name_unique before insert or update of box_no, period_month on shipments for each row execute function box_name_unique();

-- ---------------------------------------------------------------- PUR-10
create or replace function clear_purchase_history() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_lines int; n_boxes int; n_pay int; n_cn int; n_cases int; n_courier int;
begin
  if not is_system() then raise exception 'Purchase history is cleared from the database (SQL editor) only.' using errcode = 'P0001'; end if;
  select count(*) into n_lines from purchase_lines;
  select count(*) into n_boxes from shipments;
  select count(*) into n_pay from payments;
  select count(*) into n_cn from credit_notes;
  select count(*) into n_courier from courier_invoices;
  -- the usual guards (received boxes are fixed, deletions need approval, settled months) don't apply to clearing everything
  alter table shipment_items disable trigger user;  alter table purchase_lines disable trigger user;
  alter table shipments disable trigger user;       alter table payments disable trigger user;
  alter table payment_allocations disable trigger user; alter table credit_notes disable trigger user;
  alter table receipt_counts disable trigger user;  alter table stock_credits disable trigger user;
  alter table courier_invoices disable trigger user; alter table courier_invoice_boxes disable trigger user;
  alter table shipment_deletion_requests disable trigger user; alter table stock_events disable trigger user;
  alter table cases disable trigger user;           alter table case_events disable trigger user;

  delete from cases where entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'credit_notes')
     or flag_id in (select id from flags where entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'credit_notes'));
  get diagnostics n_cases = row_count;
  delete from flags where entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'credit_notes');
  delete from payment_allocations; delete from payments; delete from credit_notes;
  delete from courier_invoice_boxes; delete from courier_invoices;
  delete from stock_events where shipment_id is not null or shipment_item_id is not null;
  delete from receipt_counts; delete from stock_credits; delete from shipment_items;
  update losses set shipment_id = null, shipment_item_id = null where shipment_id is not null or shipment_item_id is not null;
  delete from shipment_deletion_requests; delete from purchase_lines; delete from shipments;

  alter table shipment_items enable trigger user;  alter table purchase_lines enable trigger user;
  alter table shipments enable trigger user;       alter table payments enable trigger user;
  alter table payment_allocations enable trigger user; alter table credit_notes enable trigger user;
  alter table receipt_counts enable trigger user;  alter table stock_credits enable trigger user;
  alter table courier_invoices enable trigger user; alter table courier_invoice_boxes enable trigger user;
  alter table shipment_deletion_requests enable trigger user; alter table stock_events enable trigger user;
  alter table cases enable trigger user;           alter table case_events enable trigger user;

  insert into audit_log (table_name, row_key, action, changed_by, reason, old_data)
  values ('purchase_lines', 'all', 'DELETE', auth.uid(), 'PUR-10: all purchase history cleared', jsonb_build_object('cleared', 'all purchase history (PUR-10)', 'lines', n_lines, 'boxes', n_boxes,
          'payments', n_pay, 'credit_notes', n_cn, 'courier_invoices', n_courier, 'cases', n_cases));
  return jsonb_build_object('purchase_lines', n_lines, 'boxes', n_boxes, 'payments', n_pay, 'credit_notes', n_cn, 'courier_invoices', n_courier, 'cases', n_cases);
end $$;
revoke all on function clear_purchase_history() from public, anon, authenticated;


-- ---- PUR-10: backup copies, then the fresh start
create table if not exists purchase_lines_backup_20261212 as select * from purchase_lines;
alter table purchase_lines_backup_20261212 enable row level security;
create table if not exists shipments_backup_20261212 as select * from shipments;
alter table shipments_backup_20261212 enable row level security;
create table if not exists shipment_items_backup_20261212 as select * from shipment_items;
alter table shipment_items_backup_20261212 enable row level security;
create table if not exists payments_backup_20261212 as select * from payments;
alter table payments_backup_20261212 enable row level security;
create table if not exists payment_allocations_backup_20261212 as select * from payment_allocations;
alter table payment_allocations_backup_20261212 enable row level security;
create table if not exists credit_notes_backup_20261212 as select * from credit_notes;
alter table credit_notes_backup_20261212 enable row level security;
create table if not exists courier_invoices_backup_20261212 as select * from courier_invoices;
alter table courier_invoices_backup_20261212 enable row level security;
create table if not exists courier_invoice_boxes_backup_20261212 as select * from courier_invoice_boxes;
alter table courier_invoice_boxes_backup_20261212 enable row level security;
create table if not exists receipt_counts_backup_20261212 as select * from receipt_counts;
alter table receipt_counts_backup_20261212 enable row level security;
create table if not exists cases_backup_20261212 as select * from cases;
alter table cases_backup_20261212 enable row level security;
create table if not exists case_events_backup_20261212 as select * from case_events;
alter table case_events_backup_20261212 enable row level security;
create table if not exists flags_backup_20261212 as select * from flags;
alter table flags_backup_20261212 enable row level security;
create table if not exists stock_events_backup_20261212 as select * from stock_events;
alter table stock_events_backup_20261212 enable row level security;

select clear_purchase_history();
