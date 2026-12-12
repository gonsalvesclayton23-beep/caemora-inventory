-- CIMS update, 15 Dec 2026: editing a margin line saves its name, ASIN and FNSKU (MRG-28 fix).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run once.

-- MRG-28: editing a margin line saves its name, ASIN and FNSKU again. In 034 a comment on the update line swallowed
-- "name = …, asin = …, fnsku = …", so only the costs, owner and notes of an existing line were saved.

create or replace function save_margin_product(p jsonb) returns bigint
language plpgsql set search_path = public as $$
declare pid bigint := nullif(p ->> 'id', '')::bigint; x jsonb; n int;
begin
  if not is_admin() then raise exception 'Only an admin can change margins.' using errcode = 'P0001'; end if;
  -- MRG-11: both costs are required (0 is a valid courier cost)
  if nullif(p ->> 'product_cost', '') is null then raise exception 'Enter a product cost' using errcode = 'P0001'; end if;
  if nullif(p ->> 'courier_cost', '') is null then raise exception 'Enter a courier cost (enter 0 if there is none)' using errcode = 'P0001'; end if;
  if pid is null then
    insert into margin_products (product_id, name, asin, fnsku, owner, notes, product_cost, product_cost_currency, courier_cost,
                                 courier_currency, fx_rate, fx_source, fx_rate_date)
    values ((p ->> 'product_id')::bigint, p ->> 'name', p ->> 'asin', p ->> 'fnsku', p ->> 'owner', p ->> 'notes',
            coalesce((p ->> 'product_cost')::numeric, 0), coalesce(p ->> 'product_cost_currency', 'INR')::currency_code,
            coalesce((p ->> 'courier_cost')::numeric, 0), coalesce(p ->> 'courier_currency', 'INR')::currency_code,
            (p ->> 'fx_rate')::numeric, nullif(p ->> 'fx_source', ''), nullif(p ->> 'fx_rate_date', '')::date)
    returning id into pid;
  else
    update margin_products set product_id = coalesce((p ->> 'product_id')::bigint, product_id),  -- PRD-10: an update keeps its product
           name = p ->> 'name', asin = p ->> 'asin', fnsku = p ->> 'fnsku',
           owner = p ->> 'owner', notes = p ->> 'notes',
           product_cost = coalesce((p ->> 'product_cost')::numeric, 0), product_cost_currency = coalesce(p ->> 'product_cost_currency', 'INR')::currency_code,
           courier_cost = coalesce((p ->> 'courier_cost')::numeric, 0), courier_currency = coalesce(p ->> 'courier_currency', 'INR')::currency_code,
           fx_rate = (p ->> 'fx_rate')::numeric
     where id = pid;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'Line not found.' using errcode = 'P0001'; end if;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p -> 'platforms', '[]')) loop
    if exists (select 1 from margin_lines where margin_product_id = pid and channel = x ->> 'channel') then
      update margin_lines set company_code = x ->> 'company_code', selling_price = (x ->> 'selling_price')::numeric,
             tax_override_pct = (x ->> 'tax_override_pct')::numeric, hidden = coalesce((x ->> 'hidden')::boolean, false),
             listing_status = coalesce(x ->> 'listing_status', 'listed'),
             referral_pct = (x ->> 'referral_pct')::numeric, fba_fee = (x ->> 'fba_fee')::numeric, promo_per_unit = (x ->> 'promo_per_unit')::numeric,
             local_shipping = (x ->> 'local_shipping')::numeric, misc_expense = (x ->> 'misc_expense')::numeric, ad_pct = (x ->> 'ad_pct')::numeric,
             category_fee_pct = (x ->> 'category_fee_pct')::numeric
       where margin_product_id = pid and channel = x ->> 'channel'
         and (company_code, selling_price, tax_override_pct, hidden, listing_status, referral_pct, fba_fee, promo_per_unit,
              local_shipping, misc_expense, ad_pct, category_fee_pct)
             is distinct from
             (x ->> 'company_code', (x ->> 'selling_price')::numeric, (x ->> 'tax_override_pct')::numeric, coalesce((x ->> 'hidden')::boolean, false),
              coalesce(x ->> 'listing_status', 'listed'), (x ->> 'referral_pct')::numeric, (x ->> 'fba_fee')::numeric, (x ->> 'promo_per_unit')::numeric,
              (x ->> 'local_shipping')::numeric, (x ->> 'misc_expense')::numeric, (x ->> 'ad_pct')::numeric, (x ->> 'category_fee_pct')::numeric);
    elsif (x ->> 'selling_price') is not null or coalesce((x ->> 'hidden')::boolean, false) then
      insert into margin_lines (margin_product_id, channel, company_code, selling_price, tax_override_pct, hidden, listing_status,
                                referral_pct, fba_fee, promo_per_unit, local_shipping, misc_expense, ad_pct, category_fee_pct)
      values (pid, x ->> 'channel', x ->> 'company_code', (x ->> 'selling_price')::numeric, (x ->> 'tax_override_pct')::numeric,
              coalesce((x ->> 'hidden')::boolean, false), coalesce(x ->> 'listing_status', 'listed'),
              (x ->> 'referral_pct')::numeric, (x ->> 'fba_fee')::numeric, (x ->> 'promo_per_unit')::numeric,
              (x ->> 'local_shipping')::numeric, (x ->> 'misc_expense')::numeric, (x ->> 'ad_pct')::numeric, (x ->> 'category_fee_pct')::numeric);
    end if;
  end loop;
  return pid;
end $$;
