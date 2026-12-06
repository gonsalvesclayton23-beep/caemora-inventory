-- ============================================================================================================
-- 12 Dec 2026 — PRD-14: load the products catalogue from the "GOEN-PMS" sheet (Goenche, Amazon).
-- Paste the whole file into the Supabase SQL editor and press Run. Run it once, after 2026-12-11_match_payment_to_boxes.sql.
-- What it does:
--   * Products get a Parent name; CAE IDs are written CAE-00001 from now on (old IDs keep their number).
--   * Loads the 47 sheet rows (46 products: CAE-00005 is one product on two Amazon listings).
--     Products already in the app are matched (CAE ID, FNSKU, ASIN, then name), so purchases, boxes and payments stay linked.
--   * Every product NOT in the sheet is switched off: hidden from the catalogue and pickers, but kept, with its history.
--   * Every margin line NOT in the sheet is removed. A copy is kept first in margin_products_backup_20261212 /
--     margin_lines_backup_20261212, so nothing is lost.
--   * New products continue from CAE-00047.
-- ============================================================================================================

-- PRD-14 (12 Dec 2026): the products catalogue is loaded from Clayton's catalogue sheet (one company's tab at a time).
-- * Products have a parent name (the brand or range, e.g. "Colgate") as well as their own (child) name.
-- * CAE IDs are written CAE-00001 from now on (the sheet's format); new products continue after the highest one.
-- * import_catalogue(company, rows, replace) loads the rows: each row is matched to an existing product (its FNSKU, then
--   ASIN, then the same name ignoring capitals/spaces/punctuation) so purchases, boxes and payments stay linked;
--   rows with no match become new products. A row's ASIN / FNSKU / SKU become that company's Amazon listing (a product can
--   have several). Its costs and Amazon fees become the product's margin line (Amazon FBA only; other platforms left blank).
--   With replace = true, every other product is switched off (kept for history, hidden from the catalogue and pickers) and
--   every other margin line is removed; the switched-off products' old IDs become OLD-CAE-00123 so new products continue
--   straight after the sheet's highest CID.
-- Run only as a system load (the SQL editor): the app's own checks (duplicates, fixed IDs, price approval) don't apply.

alter table products add column parent_name text;

-- CAE-00001 from now on
create or replace function cae_code(p_n bigint) returns text language sql immutable as $$
  select 'CAE-' || lpad(p_n::text, 5, '0')
$$;
-- the IDs already given are rewritten the same way (CAE0012 -> CAE-00012); the number is unchanged
update products set cae_code = cae_code(cae_number(cae_code)) where cae_code ~ '^CAE[0-9]+$';
update margin_products set cae_code = cae_code(cae_number(cae_code)) where cae_code ~ '^CAE[0-9]+$';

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
      update products set cae_code = r ->> 'cid', name = btrim(r ->> 'child'), parent_name = nullif(btrim(r ->> 'parent'), ''), active = true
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


-- ---- backup of the margin sheet before it is replaced
create table if not exists margin_products_backup_20261212 as select * from margin_products;
create table if not exists margin_lines_backup_20261212 as select * from margin_lines;
alter table margin_products_backup_20261212 enable row level security;
alter table margin_lines_backup_20261212 enable row level security;

-- ---- the GOEN-PMS sheet (47 rows)
select import_catalogue('GOE', $rows$[
{"cid": "CAE-00001", "parent": "Cello Pen", "child": "Cello-Gripper 0.5mm - Black -X10", "asin": "B07HC859R9", "fnsku": "X002GU0HQR", "sku": "CE-123-BLK", "product_cost": 80, "product_cost_currency": "INR", "courier_cost": 55, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.5, "referral_pct": 8.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00002", "parent": "Coffee Scrub", "child": "Coffee Scrub 130g -X2", "asin": "B0GJSK37H7", "fnsku": "X002I0DRZN", "sku": "COFFEE15", "product_cost": 3.24, "product_cost_currency": "GBP", "courier_cost": 0, "courier_currency": "GBP", "fx_rate": 118, "selling_price": 8.5, "referral_pct": 8.0, "fba_fee": 2.56, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00003", "parent": "Colgate", "child": "Colgate Pain Out-10g X1", "asin": "B0DZX8NGY6", "fnsku": "X002PX4BFD", "sku": "PAINOUT (1)", "product_cost": 82, "product_cost_currency": "INR", "courier_cost": 20, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.1, "referral_pct": 8.0, "fba_fee": 1.42, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00004", "parent": "Colgate", "child": "Colgate Gentle Enamel Expert (4)", "asin": "B08G5GPXHR", "fnsku": "X002PXS3BV", "sku": "COL-EXP-4", "product_cost": 220, "product_cost_currency": "INR", "courier_cost": 62, "courier_currency": "INR", "fx_rate": 118, "selling_price": 6.75, "referral_pct": 8.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00005", "parent": "Colgate", "child": "Colgate Slim Soft Charcoal-B2G2 (4)", "asin": "B081QY84M2", "fnsku": "X002PXPSXR", "sku": "COL-SLIM-4", "product_cost": 145, "product_cost_currency": "INR", "courier_cost": 45, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.1, "referral_pct": 8.0, "fba_fee": 1.52, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00005", "parent": "Colgate", "child": "Colgate Slim Soft Charcoal-B2G2 (4)", "asin": "B010V82ZD0", "fnsku": "X002QLMM0F", "sku": "COL-SLIM-4(2nd)", "product_cost": 145, "product_cost_currency": "INR", "courier_cost": 45, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.1, "referral_pct": 8.0, "fba_fee": 1.52, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00006", "parent": "Colgate", "child": "Colgate PerioGard Ultra Soft (1)", "asin": "B0CVXJD3JJ", "fnsku": "X002HCK0X9", "sku": "COLG-PER-BR", "product_cost": 122, "product_cost_currency": "INR", "courier_cost": 35, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.66, "referral_pct": 8.0, "fba_fee": 1.46, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00007", "parent": "Colgate", "child": "Colgate Sensitive Toothbrush (4)", "asin": "B075WYTKXC", "fnsku": "X002NX8RMD", "sku": "COG-SEN-4", "product_cost": 115, "product_cost_currency": "INR", "courier_cost": 60, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.5, "referral_pct": 8.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00008", "parent": "Colgate", "child": "Colgate Zig Zag Toothbrush (6)", "asin": "B075WYW77V", "fnsku": "X002EPDV2L", "sku": "X4-YVT9-GWTQ", "product_cost": 110, "product_cost_currency": "INR", "courier_cost": 68, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.9, "referral_pct": 8.0, "fba_fee": 1.57, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00009", "parent": "Colgate", "child": "Colgate Gentle Ultrafoam (2)", "asin": "B08G5J8YQP", "fnsku": "X002FH3X03", "sku": "74-5TF5-WX0J", "product_cost": 200, "product_cost_currency": "INR", "courier_cost": 45, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.8, "referral_pct": 8.0, "fba_fee": 1.89, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00010", "parent": "Dental", "child": "SND Dental filling Kit-China", "asin": "B0H8PHBRBC", "fnsku": "", "sku": "YD Cement", "product_cost": 3.42, "product_cost_currency": "GBP", "courier_cost": 0, "courier_currency": "GBP", "fx_rate": 118, "selling_price": 15.99, "referral_pct": 15.0, "fba_fee": 2.4, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00011", "parent": "ENO-Sachets", "child": "ENO fruit salt Sachet-Flavor Lemon 15's (5g ea)", "asin": "B01AVIYWS6", "fnsku": "X002PZTOIF", "sku": "ENO-LEM-15", "product_cost": 135, "product_cost_currency": "INR", "courier_cost": 65, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.8, "referral_pct": 5.0, "fba_fee": 1.7, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00012", "parent": "ENO-Sachets", "child": "ENO fruit salt Sachet-Flavor Regular 15's (5g ea)", "asin": "B00KRANEOC", "fnsku": "X0025C351Z", "sku": "AA-MMFZ-SPEM", "product_cost": 135, "product_cost_currency": "INR", "courier_cost": 65, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.65, "referral_pct": 5.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00013", "parent": "Fair & Lovely (Womens)", "child": "Fair & Lovely Multi vit whitening Cream-25g X1", "asin": "B008NMBEH0", "fnsku": "X002F2K8R9", "sku": "L6-Z783-5MX0", "product_cost": 70, "product_cost_currency": "INR", "courier_cost": 35, "courier_currency": "INR", "fx_rate": 118, "selling_price": 3.4, "referral_pct": 8.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00014", "parent": "Garnier", "child": "Garnier Skin Natural Wrinkle Lift AG-40g", "asin": "B00791D32U", "fnsku": "X002LJ9A07", "sku": "GAR_40", "product_cost": 315, "product_cost_currency": "INR", "courier_cost": 65, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.4, "referral_pct": 8.0, "fba_fee": 2.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00015", "parent": "Garnier", "child": "Garnier Yoghurt Night Cream-40g", "asin": "B005P4WPG8", "fnsku": "X002EGZA0V", "sku": "WY-4NQI-T39J", "product_cost": 260, "product_cost_currency": "INR", "courier_cost": 65, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.65, "referral_pct": 8.0, "fba_fee": 2.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00016", "parent": "Garnier", "child": "Garnier Sheet mask Hydra Bomb with Pomeg X3", "asin": "B09H37JZJK", "fnsku": "X002LL38Z3", "sku": "GARN-3BL", "product_cost": 330, "product_cost_currency": "INR", "courier_cost": 80, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.5, "referral_pct": 8.0, "fba_fee": 1.73, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00017", "parent": "Garnier", "child": "Garnier Color Naturals hair color, Shade 4.20 -W/Burgundy", "asin": "B07BHPCKYX", "fnsku": "X002IPD41F", "sku": "WINEBURG420", "product_cost": 210, "product_cost_currency": "INR", "courier_cost": 133, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.5, "referral_pct": 8.0, "fba_fee": 2.65, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00018", "parent": "Garnier", "child": "Garnier Color Naturals hair color, Shade 3.16 -Burgundy", "asin": "B006LXAXNE", "fnsku": "X002IO1Q1B", "sku": "burgandy316", "product_cost": 210, "product_cost_currency": "INR", "courier_cost": 133, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.5, "referral_pct": 8.0, "fba_fee": 2.65, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00019", "parent": "Garnier", "child": "Garnier Color Naturals hair color, Shade 4 -Brown", "asin": "B006LXAYU6", "fnsku": "X002DQSC1V", "sku": "CS-XAG7-J8PZ", "product_cost": 210, "product_cost_currency": "INR", "courier_cost": 133, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.3, "referral_pct": 8.0, "fba_fee": 2.65, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00020", "parent": "Glow & Handsome (Mens)", "child": "Glow & Handsome Instant Brightness Cream-25g X1", "asin": "B08GL2V6M4", "fnsku": "X002FPKP5B", "sku": "RT-TP03-2RAF", "product_cost": 95, "product_cost_currency": "INR", "courier_cost": 35, "courier_currency": "INR", "fx_rate": 118, "selling_price": 3.8, "referral_pct": 8.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00021", "parent": "Goat Milk Soap", "child": "Goat Milk Soap 100g -X3", "asin": "B0H6WWHBBG", "fnsku": "X002NJXRLX", "sku": "GOAT_BAR", "product_cost": 165, "product_cost_currency": "INR", "courier_cost": 230, "courier_currency": "INR", "fx_rate": 118, "selling_price": 9.8, "referral_pct": 8.0, "fba_fee": 1.87, "promo": 2, "tax_pct": 0},
{"cid": "CAE-00022", "parent": "Ketoskin AF Cream-UK", "child": "Ketoskin AF Cream-60g X1", "asin": "B0HBCMFW6P", "fnsku": "X002NECWP5", "sku": "YO-SAN3-496J", "product_cost": 2.67, "product_cost_currency": "GBP", "courier_cost": 0, "courier_currency": "GBP", "fx_rate": 118, "selling_price": 11.99, "referral_pct": 15.0, "fba_fee": 2.65, "promo": 3.6, "tax_pct": 0},
{"cid": "CAE-00023", "parent": "Kozicare Cream", "child": "Kozicare Skin Whitening Cream -15g X1", "asin": "B017HH9PMM", "fnsku": "X002H3RWGB", "sku": "KOZI-123", "product_cost": 105, "product_cost_currency": "INR", "courier_cost": 23, "courier_currency": "INR", "fx_rate": 118, "selling_price": 4.15, "referral_pct": 8.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00024", "parent": "Maybelline", "child": "Maybelline Eye Pencil Colossal Kajal Std Black", "asin": "B00SBDV8YA", "fnsku": "X002EI57MZ", "sku": "J5-MGY9-QQYH", "product_cost": 188, "product_cost_currency": "INR", "courier_cost": 18, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.2, "referral_pct": 8.0, "fba_fee": 1.46, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00025", "parent": "Paradontax", "child": "Parodontax Fluoride Toothpaste -75ml X1", "asin": "B00DSPI556", "fnsku": "X002LL9Q9Z", "sku": "PARO-FLR-75", "product_cost": 95, "product_cost_currency": "INR", "courier_cost": 73, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.5, "referral_pct": 8.0, "fba_fee": 2.42, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00026", "parent": "Pentonic", "child": "Pentonic LINC Ball Point Pen - Black -X10", "asin": "B07LH2KW67", "fnsku": "X002H04KZP", "sku": "LINC-10-BLK", "product_cost": 80, "product_cost_currency": "INR", "courier_cost": 60, "courier_currency": "INR", "fx_rate": 118, "selling_price": 6, "referral_pct": 15.0, "fba_fee": 1.7, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00027", "parent": "Pentonic", "child": "Pentonic LINC Ball Point Pen - Mix -X10", "asin": "B0838971FW", "fnsku": "X002IN8HSR", "sku": "PNTMIX10", "product_cost": 80, "product_cost_currency": "INR", "courier_cost": 60, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7, "referral_pct": 15.0, "fba_fee": 1.7, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00028", "parent": "Ponds", "child": "POND'S Moisturising Cold Cream -55ml", "asin": "B0BQF6QS5V", "fnsku": "X002F2KJJB", "sku": "6D-ARJT-1J1A", "product_cost": 130, "product_cost_currency": "INR", "courier_cost": 60, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.85, "referral_pct": 8.0, "fba_fee": 2.65, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00029", "parent": "Tiger Balm", "child": "Tiger Balm Red & White -9ml X2", "asin": "B071NQMVVP", "fnsku": "X002MKTO8X", "sku": "TIGB-9ML-GOE", "product_cost": 90, "product_cost_currency": "INR", "courier_cost": 85, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.5, "referral_pct": 5.0, "fba_fee": 2.42, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00030", "parent": "Tiger Balm", "child": "Tiger Balm Red & White -21ml X2", "asin": "B0F2N2FSDS", "fnsku": "X002PYAV65", "sku": "T BALM RED&WHITE", "product_cost": 170, "product_cost_currency": "INR", "courier_cost": 110, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7, "referral_pct": 5.0, "fba_fee": 2.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00031", "parent": "Trodat Stamp", "child": "Trodat Printy 4810 Self Inking -Black", "asin": "B00LZTB88S", "fnsku": "", "sku": "TRODAT", "product_cost": 200, "product_cost_currency": "INR", "courier_cost": 30, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7, "referral_pct": 15.0, "fba_fee": 2.3, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00032", "parent": "Uni Ball", "child": "uni-ball UB-150 - Red -X3", "asin": "B0D429DG4K", "fnsku": "X002E16MIF", "sku": "ZV-U627-ZO52", "product_cost": 192, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.44, "referral_pct": 15.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00033", "parent": "Uni ball", "child": "uni-ball UB-150 - Mix -X4 (RBGB)", "asin": "B00ON14D5A", "fnsku": "X002E11ERT", "sku": "4A-1VV6-4JSB", "product_cost": 255, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 6.25, "referral_pct": 15.0, "fba_fee": 1.52, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00034", "parent": "Uni ball", "child": "uni-ball UB-150 - Red -X5", "asin": "B0D4QVC9HL", "fnsku": "X002LHXJM9", "sku": "UB150-RD-5", "product_cost": 320, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.17, "referral_pct": 15.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00035", "parent": "Uni ball", "child": "uni-ball UB-150 - Black -X5", "asin": "B002XZLGX0", "fnsku": "X002EKCFUP", "sku": "QY-7KAK-5RCG", "product_cost": 320, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.45, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00036", "parent": "Uni ball", "child": "uni-ball UB-150 - Green -X6", "asin": "B0B5B6FSLV", "fnsku": "X002QULPLN", "sku": "UB-150-GRN-6", "product_cost": 385, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.45, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00037", "parent": "Uni ball", "child": "uni-ball UM-153S Gel Impact -Black -X5", "asin": "B0B94QWRSJ", "fnsku": "X002E186XT", "sku": "0C-P0XI-V4BW", "product_cost": 440, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 9.99, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00038", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Green -X3", "asin": "B019Y5TKDO", "fnsku": "X0025BBSLP", "sku": "9T-I2CE-R6GV", "product_cost": 192, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.8, "referral_pct": 15.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00039", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Black -X3", "asin": "B00J4LTIEU", "fnsku": "X002FDQEPX", "sku": "EX-JC85-F0A5", "product_cost": 192, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.45, "referral_pct": 15.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00040", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Black -X3-New", "asin": "B00S4Y6U3U", "fnsku": "X002LOVJO7", "sku": "UB-3-BLK", "product_cost": 192, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.5, "referral_pct": 15.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00041", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Black -X4", "asin": "B0CGVBRWLT", "fnsku": "X002E186BB", "sku": "9R-A29V-UPW3", "product_cost": 255, "product_cost_currency": "INR", "courier_cost": 37, "courier_currency": "INR", "fx_rate": 118, "selling_price": 6.16, "referral_pct": 15.0, "fba_fee": 1.52, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00042", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Black -X6", "asin": "B09SB36BJV", "fnsku": "X002Q8HJO7", "sku": "UB-157-BLK-6", "product_cost": 385, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.5, "referral_pct": 15.0, "fba_fee": 1.7, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00043", "parent": "Uni ball", "child": "uni-ball UB-157-RB pen 0.7mm - Blue -X6", "asin": "B09SBKKDJT", "fnsku": "X002MFBXAZ", "sku": "UB-BL-06", "product_cost": 385, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 8.5, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00044", "parent": "Uni ball", "child": "uni-ball UB-157-Mix-Tropical -X5", "asin": "B014V7R6SQ", "fnsku": "X002E14ZKH", "sku": "GC-3MBO-V9L5", "product_cost": 320, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.38, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00045", "parent": "Uni ball", "child": "uni-ball UB-157-Mix-Pink-Swatch -X5", "asin": "B004W6EAVI", "fnsku": "X002EKBZVF", "sku": "SE-A8OE-77R6", "product_cost": 320, "product_cost_currency": "INR", "courier_cost": 47, "courier_currency": "INR", "fx_rate": 118, "selling_price": 7.51, "referral_pct": 15.0, "fba_fee": 1.67, "promo": 0, "tax_pct": 0},
{"cid": "CAE-00046", "parent": "Vicks", "child": "Vicks Inhaler Nasal Stick -0.5ml X3", "asin": "B00HTOE132", "fnsku": "X002OIZGDZ", "sku": "INH-GOE-3", "product_cost": 175, "product_cost_currency": "INR", "courier_cost": 30, "courier_currency": "INR", "fx_rate": 118, "selling_price": 5.5, "referral_pct": 5.0, "fba_fee": 1.5, "promo": 0, "tax_pct": 0}
]$rows$::jsonb, true);
