-- =====================================================================================================================
-- CIMS SAMPLE DATA: LOAD (test data only; remove it before go-live with delete-sample-data.sql)
-- Paste the whole file into the Supabase SQL editor and press Run. Safe to run once; running it again adds nothing
-- (it stops if sample data is already loaded).
--
-- What it adds (nothing you entered is changed or replaced):
--   Sales        all 7 companies, Jan 2025 to Dec 2026: only months that have no figure yet
--   Margins      every margin product gets Amazon FBM, eBay, Shopify, OnBuy and Etsy lines it doesn't have yet,
--                priced so some platforms make a return and some lose money; if there are fewer than 15 margin
--                products, catalogue products are added (all six platforms) to make 15
--   Purchases    2-3 boxes a month, Jul 2026 to Dec 2026 ("Box Sample 1" ...; invoices SMP-...), received except
--                December's, which are in transit; one box is received short
--   Returns      customer returns, Aug 2026 to Dec 2026 (order refs SMP-RET-...): older ones received and put back
--                in stock, recent ones waiting
--   Losses       refunds and losses, Jul 2026 to Dec 2026 (reference SMP-LOSS-...), some partly reimbursed
--   Not touched  daily dispatch, inventory counts, payments
--
-- Every row it adds is listed in the table sample_rows, so the delete file removes exactly these rows.
-- No cases, flags, stock movements or audit entries are created by loading (their triggers are paused while loading).
-- =====================================================================================================================
begin;

do $$ begin
  if to_regclass('public.sample_rows') is not null then
    raise exception 'Sample data is already loaded. Run delete-sample-data.sql first if you want to load it again.';
  end if;
end $$;

create table sample_rows (tbl text not null, id bigint not null, primary key (tbl, id));
alter table sample_rows enable row level security;   -- not readable through the app

select setseed(0.2026);

-- the months used by purchases must exist
insert into periods (month)
select generate_series('2025-01-01'::date, '2026-12-01'::date, interval '1 month')::date
on conflict do nothing;

alter table company_sales disable trigger z_audit;
alter table margin_products disable trigger z_audit;
alter table margin_lines disable trigger z_audit;
alter table shipments disable trigger user;
alter table purchase_lines disable trigger user;
alter table shipment_items disable trigger user;
alter table returns disable trigger user;
alter table return_parts disable trigger user;
alter table losses disable trigger user;
alter table loss_reimbursements disable trigger user;

-- ---------------------------------------------------------------- 1. Sales: Jan 2025 to Dec 2026, empty months only
with base(code, amt) as (values ('CMR', 16000), ('ARC', 9000), ('YD', 6500), ('GOE', 12000), ('GOA', 3500), ('GEN', 2500), ('ALS', 1800)),
months as (select generate_series('2025-01-01'::date, '2026-12-01'::date, interval '1 month')::date m),
rows as (
  select b.code, m.m,
         round((b.amt
           * (1 + 0.012 * ((extract(year from m.m) - 2025) * 12 + extract(month from m.m) - 1))       -- slow growth
           * case extract(month from m.m) when 11 then 1.35 when 12 then 1.5 when 1 then 0.8 when 2 then 0.85 else 1 end
           * (0.85 + random()::numeric * 0.3)
           * case when m.m = '2026-12-01' then 0.4 else 1 end)::numeric, 2) as amt              -- December so far
  from base b cross join months m
  where not exists (select 1 from company_sales s where s.company_code = b.code and s.month = m.m)
),
ins as (insert into company_sales (company_code, month, amount_gbp) select code, m, amt from rows returning id)
insert into sample_rows select 'company_sales', id from ins;

-- ---------------------------------------------------------------- 2. Margins
do $$
declare
  setting_num numeric;
  mp record; ch text; co text; vat numeric; landed numeric; target numeric; fee_pct numeric; fixed numeric; ship numeric; price numeric;
  ref_pct numeric; want int; have int; pid bigint; new_id bigint; i int := 0;
  s_ebay_pct numeric; s_ebay_fixed numeric; s_feevat numeric; s_dst numeric; s_ship numeric; s_misc numeric;
  s_pf jsonb := '{}';
begin
  -- fee settings (defaults if a setting is missing)
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_ebay_fee_pct'), 12.8) into s_ebay_pct;
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_ebay_fixed_fee'), 0.30) into s_ebay_fixed;
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_fee_vat_pct'), 20) into s_feevat;
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_dst_pct'), 2) into s_dst;
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_ebay_local_shipping'), 2.76) into s_ship;
  select coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_ebay_misc'), 0.05) into s_misc;
  foreach ch in array array['shopify', 'onbuy', 'etsy'] loop
    s_pf := s_pf || jsonb_build_object(ch, jsonb_build_object(
      'pct', coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_' || ch || '_fee_pct'), 0)
           + coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_' || ch || '_payment_pct'), 0),
      'fixed', coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_' || ch || '_fixed_fee'), 0)
           + coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_' || ch || '_payment_fixed'), 0),
      'vat', coalesce((select (value #>> '{}')::numeric from settings where key = 'margin_' || ch || '_fee_vat_pct'), 0)));
  end loop;

  -- top up to 15 margin products from the catalogue (products with an agreed cost and no margin product yet)
  select count(*) into have from margin_products;
  want := greatest(0, 15 - have);
  for pid in
    select p.id from products p
    where p.active and p.agreed_unit_price is not null and not exists (select 1 from margin_products m where m.product_id = p.id)
      and not exists (select 1 from margin_products m where lower(btrim(m.name)) = lower(btrim(p.name)))
    order by random() limit want
  loop
    insert into margin_products (product_id, name, product_cost, product_cost_currency, courier_cost, courier_currency)
    select p.id, p.name, p.agreed_unit_price, p.agreed_price_currency, coalesce(p.agreed_courier_per_unit, 0), p.agreed_courier_currency
    from products p where p.id = pid
    returning id into new_id;
    insert into sample_rows values ('margin_products', new_id);
  end loop;

  -- every margin product: the platforms it doesn't have yet
  for mp in select m.*, (select l.company_code from margin_lines l where l.margin_product_id = m.id order by (l.channel = 'AMAZON') desc, l.id limit 1) as co,
                   (select l.referral_pct from margin_lines l where l.margin_product_id = m.id and l.channel = 'AMAZON') as ref,
                   (random()::numeric < 0.55) as good          -- some products pay, some don't
            from margin_products m order by m.id
  loop
    co := coalesce(mp.co, (array['CMR', 'GOE', 'ARC', 'YD'])[1 + floor(random()::numeric * 4)::int]);
    select default_vat_pct into vat from companies where code = co;
    landed := (case when mp.product_cost_currency = 'INR' then mp.product_cost / coalesce(mp.fx_rate, 120) else mp.product_cost end)
            + (case when mp.courier_currency = 'INR' then mp.courier_cost / coalesce(mp.fx_rate, 120) else mp.courier_cost end);
    if landed <= 0 then landed := 1; end if;
    foreach ch in array array['AMAZON', 'AMAZON_FBM', 'EBAY', 'SHOPIFY', 'ONBUY', 'ETSY'] loop
      continue when exists (select 1 from margin_lines l where l.margin_product_id = mp.id and l.channel = ch);
      -- target ROI: a paying product mostly lands 10% to 90%, a poor one -45% to +15%
      target := case when mp.good then 0.10 + random()::numeric * 0.80 else -0.45 + random()::numeric * 0.60 end;
      ref_pct := coalesce(mp.ref, 15);
      ship := case when ch = 'AMAZON' then 0 else s_ship end;
      if ch = 'AMAZON' then
        fee_pct := ref_pct / 100 * (1 + s_feevat / 100 + s_dst / 100); fixed := 2.10 * (1 + s_feevat / 100 + s_dst / 100) + 2.10 * 0.02;
      elsif ch = 'AMAZON_FBM' then
        fee_pct := ref_pct / 100 * (1 + s_feevat / 100 + s_dst / 100); fixed := 0;
      elsif ch = 'EBAY' then
        fee_pct := s_ebay_pct / 100 * (1 + s_feevat / 100); fixed := s_ebay_fixed * (1 + s_feevat / 100);
      else
        fee_pct := (s_pf -> lower(ch) ->> 'pct')::numeric / 100 * (1 + (s_pf -> lower(ch) ->> 'vat')::numeric / 100);
        fixed := (s_pf -> lower(ch) ->> 'fixed')::numeric * (1 + (s_pf -> lower(ch) ->> 'vat')::numeric / 100);
      end if;
      price := (landed * (1 + target) + ship + s_misc + fixed) / greatest(0.3, 1 - fee_pct - vat / 100);
      price := greatest(0.99, ceil(price) - 0.01);
      insert into margin_lines (margin_product_id, channel, company_code, listing_status, referral_pct, fba_fee, local_shipping, misc_expense, selling_price)
      values (mp.id, ch, co, 'listed',
              case when ch in ('AMAZON', 'AMAZON_FBM') then ref_pct end,
              case when ch = 'AMAZON' then 2.10 end,
              case when ch = 'AMAZON' then null else ship end,
              s_misc, price)
      returning id into new_id;
      insert into sample_rows values ('margin_lines', new_id);
      i := i + 1;
    end loop;
  end loop;
  raise notice 'Margins: % platform lines added', i;
end $$;

-- ---------------------------------------------------------------- 3. Purchases: boxes, Jul 2026 to Dec 2026
do $$
declare
  m date; n int := 0; k int; b int; sid bigint; lid bigint; co text; dest text; v record; p record; q int; short int;
  inv text; inv_date date; fx numeric; status shipment_status; rcvd date; price numeric; courier numeric;
  peace bigint; gbp_vendor bigint;
begin
  select id into peace from vendors where kind = 'india_partner' and active order by id limit 1;
  if peace is null then select id into peace from vendors where default_currency = 'INR' and active and kind <> 'courier' order by id limit 1; end if;
  select id into gbp_vendor from vendors where default_currency = 'GBP' and active and kind <> 'courier' order by id limit 1;
  if peace is null then raise notice 'Purchases: no ₹ supplier found, skipped'; return; end if;

  for m in select generate_series('2026-07-01'::date, '2026-12-01'::date, interval '1 month')::date loop
    select inr_per_gbp into fx from fx_rates where month = m;
    fx := coalesce(fx, (select inr_per_gbp from daily_fx_rates order by rate_date desc limit 1), 120);
    for b in 1 .. 2 + floor(random()::numeric * 2)::int loop
      n := n + 1;
      co := (array['CMR', 'CMR', 'GOE', 'ARC', 'YD'])[1 + floor(random()::numeric * 5)::int];
      dest := case when random()::numeric < 0.65 then 'amazon' else 'home' end;
      inv_date := m + (2 + floor(random()::numeric * 10))::int;
      if m = '2026-12-01' then inv_date := least(inv_date, current_date); end if;
      status := case when m = '2026-12-01' then 'in_transit' when n = 4 then 'received_partial' else 'received' end;
      rcvd := case when status = 'in_transit' then null else inv_date + 18 + floor(random()::numeric * 8)::int end;
      insert into shipments (period_month, company_code, channel, box_no, amazon_shipment_id, created_on, courier, tracking_no, status, received_on, received_by, destination, weight_kg, notes)
      values (m, co, (case when dest = 'amazon' then 'FBA' else 'FBM' end)::sales_channel, 'Sample ' || n,
              case when dest = 'amazon' then 'FBA15SMP' || lpad(n::text, 4, '0') end,
              inv_date + 2, 'Krystal Couriers', 'KC' || (700000 + n * 137), status, rcvd, case when rcvd is not null then 'Sample' end,
              dest, round((12 + random()::numeric * 11)::numeric, 1), 'Sample data')
      returning id into sid;
      insert into sample_rows values ('shipments', sid);

      -- one box in four from the £ supplier (if there is one), the rest from the Indian partner
      select * into v from vendors where id = case when gbp_vendor is not null and n % 4 = 0 then gbp_vendor else peace end;
      inv := 'SMP-' || to_char(m, 'YYMM') || '-' || n;
      for p in
        select * from products
        where active and category = 'stock' and agreed_unit_price is not null and agreed_price_currency::text = v.default_currency::text
        order by random() limit 2 + floor(random()::numeric * 3)::int
      loop
        q := (array[10, 20, 24, 30, 40, 50, 60, 100])[1 + floor(random()::numeric * 8)::int];
        short := case when status = 'received_partial' and random()::numeric < 0.6 then 1 + floor(random()::numeric * 3)::int else 0 end;
        price := round(p.agreed_unit_price * (0.92 + random()::numeric * 0.16), 2);
        courier := round(coalesce(p.agreed_courier_per_unit, case when v.default_currency = 'INR' then 45 else 0.4 end) * (0.95 + random()::numeric * 0.1), 2);
        insert into purchase_lines (period_month, shipment_id, product_id, company_code, vendor_id, category, qty, unit_price, currency, courier_per_unit,
                                    invoice_no, invoice_date, short_qty, fx_inr_per_gbp, fx_rate_date, remarks)
        values (m, sid, p.id, co, v.id, 'stock', q, price, v.default_currency, courier, inv, inv_date, short, fx, inv_date, 'Sample data')
        returning id into lid;
        insert into sample_rows values ('purchase_lines', lid);
        insert into shipment_items (shipment_id, purchase_line_id, qty, short_qty, counted_at)
        values (sid, lid, q, short, case when rcvd is not null then rcvd::timestamptz end)
        returning id into k;
        insert into sample_rows values ('shipment_items', k);
      end loop;
    end loop;
  end loop;
  raise notice 'Purchases: % boxes added', n;
end $$;

-- ---------------------------------------------------------------- 4. Returns: Aug 2026 to Dec 2026
do $$
declare
  m date; i int; n int := 0; rid bigint; pp bigint; p record; d date; plat text; got boolean; q int;
  reasons text[] := array['doesnt_fit', 'defective', 'wrong_item_ordered', 'not_as_described', 'not_collected', 'other'];
  carriers text[] := array['royal_mail', 'evri', 'dpd', 'royal_mail', 'evri'];
  plats text[] := array['EBAY', 'AMAZON_FBM', 'SHOPIFY', 'ONBUY', 'ETSY', 'EBAY', 'AMAZON_FBM'];
begin
  for m in select generate_series('2026-08-01'::date, '2026-12-01'::date, interval '1 month')::date loop
    for i in 1 .. 4 + floor(random()::numeric * 4)::int loop
      n := n + 1;
      select * into p from products where active and category = 'stock' order by random() limit 1;
      exit when p.id is null;
      d := least(m + floor(random()::numeric * 27)::int, current_date - 1);
      plat := plats[1 + floor(random()::numeric * 7)::int];
      q := case when random()::numeric < 0.8 then 1 else 2 end;
      got := d < current_date - 10;          -- older returns have arrived; recent ones are on their way
      insert into returns (kind, company_code, platform, product_id, matched_by, qty, return_reason, buyer, order_ref, carrier, tracking_no, tracking_date,
                           refund_gbp, refund_type, refund_on, received_on, received_qty, received_by_name, return_postage_gbp, notes, created_at)
      values ('customer', (array['CMR', 'YD', 'GOE', 'ARC', 'GEN', 'GOA', 'ALS'])[1 + floor(random()::numeric * 7)::int], plat, p.id, 'chosen', q,
              reasons[1 + floor(random()::numeric * 6)::int], 'Sample buyer ' || n, 'SMP-RET-' || lpad(n::text, 4, '0'),
              carriers[1 + floor(random()::numeric * 5)::int], 'SMPTRK' || (100000 + n * 77), d,
              round((4 + random()::numeric * 18)::numeric, 2), case when random()::numeric < 0.7 then 'after_inspection' else 'first_scan' end, d + 2,
              case when got then d + 4 + floor(random()::numeric * 5)::int end, case when got then q end, case when got then 'Sample' end,
              case when random()::numeric < 0.4 then round((2.5 + random()::numeric * 2)::numeric, 2) end, 'Sample data', d::timestamptz)
      returning id into rid;
      insert into sample_rows values ('returns', rid);
      if got then
        insert into return_parts (return_id, condition, qty, action, action_on, state)
        values (rid, (array['new_unopened', 'opened_sellable', 'opened_unsellable'])[1 + floor(random()::numeric * 3)::int], q,
                case when random()::numeric < 0.75 then 'back_to_inventory' end, case when random()::numeric < 0.75 then d + 6 end, 'pending')
        returning id into pp;
        update return_parts set state = case when action is not null then 'done' else 'pending' end,
                                action_on = case when action is not null then coalesce(action_on, d + 6) end where id = pp;
        insert into sample_rows values ('return_parts', pp);
      end if;
    end loop;
  end loop;
  raise notice 'Returns: % added', n;
end $$;

-- ---------------------------------------------------------------- 5. Refunds and losses: Jul 2026 to Dec 2026
do $$
declare
  m date; i int; n int := 0; lid bigint; rid bigint; p record; d date; q int; ucost numeric; t text; reason text; plat text;
  types text[] := array['lost_in_transit', 'damaged_return', 'refunded_no_return', 'expired'];
  reasons text[] := array['lost_in_post', 'damaged_return', 'refunded_no_return', 'expired'];
  plats text[] := array['AMAZON', 'AMAZON_FBM', 'EBAY', 'SHOPIFY', 'ONBUY', 'ETSY'];
  k int;
begin
  for m in select generate_series('2026-07-01'::date, '2026-12-01'::date, interval '1 month')::date loop
    for i in 1 .. 3 + floor(random()::numeric * 4)::int loop
      n := n + 1;
      select * into p from products where active and category = 'stock' and agreed_unit_price is not null order by random() limit 1;
      exit when p.id is null;
      d := least(m + floor(random()::numeric * 27)::int, current_date - 1);
      q := 1 + floor(random()::numeric * 4)::int;
      k := 1 + floor(random()::numeric * 4)::int;
      t := types[k]; reason := reasons[k];
      plat := plats[1 + floor(random()::numeric * 6)::int];
      ucost := round(case when p.agreed_price_currency::text = 'INR' then (p.agreed_unit_price + coalesce(p.agreed_courier_per_unit, 0)) / 120
                          else p.agreed_unit_price + coalesce(p.agreed_courier_per_unit, 0) end, 4);
      insert into losses (occurred_on, month, type, reason, source, company_code, platform, product_id, qty, unit_cost_gbp,
                          refund_gbp, recovered_gbp, reference, notes)
      values (d, date_trunc('month', d)::date, t, reason, 'manual',
              (array['CMR', 'YD', 'GOE', 'ARC', 'GEN', 'GOA', 'ALS'])[1 + floor(random()::numeric * 7)::int], plat, p.id, q, ucost,
              case when t in ('refunded_no_return', 'damaged_return', 'lost_in_transit') then round((q * (5 + random()::numeric * 12))::numeric, 2) else 0 end,
              0, 'SMP-LOSS-' || lpad(n::text, 4, '0'), 'Sample data')
      returning id into lid;
      insert into sample_rows values ('losses', lid);
      -- about a third are partly reimbursed (Amazon / Royal Mail / platform claim)
      if random()::numeric < 0.35 and t <> 'expired' then
        insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference)
        values (lid, d + 14 + floor(random()::numeric * 10)::int, round((q * (3 + random()::numeric * 8))::numeric, 2), 'GBP', q, 'SMP-REIMB-' || n)
        returning id into rid;
        insert into sample_rows values ('loss_reimbursements', rid);
      end if;
    end loop;
  end loop;
  raise notice 'Losses: % added', n;
end $$;

alter table company_sales enable trigger z_audit;
alter table margin_products enable trigger z_audit;
alter table margin_lines enable trigger z_audit;
alter table shipments enable trigger user;
alter table purchase_lines enable trigger user;
alter table shipment_items enable trigger user;
alter table returns enable trigger user;
alter table return_parts enable trigger user;
alter table losses enable trigger user;
alter table loss_reimbursements enable trigger user;

-- what was added
select tbl as "Sample rows added", count(*) as rows from sample_rows group by tbl order by tbl;

commit;
