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
