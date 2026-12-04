-- Update for the live project (4 Dec 2026): PRD-10 every catalogue product gets a CAE ID; margin lines are linked to the
-- catalogue; returns must point to a catalogue product.
-- Run AFTER 2026-12-04_returns.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'column "cae_code" of relation "products" already exists', it has already been applied: nothing to do.
-- Margin lines keep their CAE IDs; products linked to them take those IDs; every other product is numbered after them.

-- PRD-10: products are always chosen from the catalogue, and every catalogue product has a CAE ID.
-- * One CAE sequence (margin_cae_seq, since 28 Nov) now numbers the catalogue. A new product gets the next ID; it can't be changed.
-- * Margin lines are linked to a catalogue product and carry its CAE ID (one margin line per product).
-- * Existing data: margin lines are linked by FNSKU, then ASIN, then exact name; a product linked to a margin line keeps that
--   line's CAE ID (so IDs already in use don't change); every other product is numbered after the highest ID in use,
--   alphabetically. Margin lines with no match stay "Not linked" and keep their own ID until an admin links them.
-- * A return entered on screen must point to a catalogue product (rows imported from the old workbook may wait, flagged).

alter table products add column cae_code text;

create function cae_number(p text) returns integer language sql immutable as $$ select nullif(substring(p from '[0-9]+$'), '')::integer $$;

-- the next ID, for the "This will create … with ID CAE0281" notice (a preview: the ID is given when it is saved)
create function next_cae_code() returns text language sql stable security definer set search_path = public as $$
  select cae_code((select case when is_called then last_value + 1 else last_value end from margin_cae_seq))
$$;
grant execute on function next_cae_code() to authenticated;

-- link margin lines to their catalogue product: FNSKU, then ASIN, then exact name; one margin line per product (the oldest)
create function link_margin_products() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with found as (
    select m.id, coalesce(
             (select l.product_id from listings l where nullif(btrim(m.fnsku), '') is not null and upper(l.fnsku) = upper(btrim(m.fnsku)) order by l.id limit 1),
             (select l.product_id from listings l where nullif(btrim(m.asin), '') is not null and upper(l.asin) = upper(btrim(m.asin)) order by l.id limit 1),
             (select p.id from products p where lower(btrim(p.name)) = lower(btrim(m.name)) order by p.active desc, p.id limit 1)) as pid
      from margin_products m where m.product_id is null
  ), firsts as (
    select distinct on (pid) id, pid from found
     where pid is not null and not exists (select 1 from margin_products o where o.product_id = found.pid)
     order by pid, id
  )
  update margin_products m set product_id = f.pid from firsts f where m.id = f.id;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------- existing data (quiet fixes: not changes anyone made)
alter table margin_products disable trigger user;
-- a product linked to more than one margin line keeps the oldest; the others become "Not linked"
update margin_products m set product_id = null
 where product_id is not null and exists (select 1 from margin_products o where o.product_id = m.product_id and o.id < m.id);
select link_margin_products();
alter table margin_products enable trigger user;

alter table products disable trigger user;
update products p set cae_code = m.cae_code from margin_products m where m.product_id = p.id and p.cae_code is null;
with top as (
  select greatest(coalesce((select max(cae_number(cae_code)) from margin_products), 0), coalesce((select max(cae_number(cae_code)) from products), 0),
                  (select case when is_called then last_value else 0 end from margin_cae_seq)) as n
), todo as (
  select id, row_number() over (order by lower(name), id) as k from products where cae_code is null
)
update products p set cae_code = cae_code((select n from top) + t.k) from todo t where t.id = p.id;
alter table products enable trigger user;
select setval('margin_cae_seq', greatest(coalesce((select max(cae_number(cae_code)) from margin_products), 0),
                                         coalesce((select max(cae_number(cae_code)) from products), 0), 1),
              (select count(*) > 0 from products) or (select count(*) > 0 from margin_products));
alter table products alter column cae_code set not null, add constraint products_cae_code_key unique (cae_code);
create unique index margin_products_one_per_product on margin_products (product_id) where product_id is not null;

-- ---------------------------------------------------------------- from now on
create function product_cae_code() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.cae_code := cae_code(nextval('margin_cae_seq'));      -- whatever was passed in
  elsif new.cae_code is distinct from old.cae_code and not is_system() then
    raise exception 'The CAE ID can''t be changed.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger a_product_cae_code before insert or update of cae_code on products for each row execute function product_cae_code();

-- margin lines: must be linked to a catalogue product (direct database work may still add an unlinked one); carry its CAE ID
create or replace function margin_cae_code() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- a line saved without a chosen product is linked by FNSKU, then ASIN, then exact name (the screen always sends the product)
  if tg_op = 'INSERT' and new.product_id is null and not is_system() then
    if not is_admin() then return new; end if;    -- the row-level security refuses it
    new.product_id := coalesce(
      (select l.product_id from listings l where nullif(btrim(new.fnsku), '') is not null and upper(l.fnsku) = upper(btrim(new.fnsku)) order by l.id limit 1),
      (select l.product_id from listings l where nullif(btrim(new.asin), '') is not null and upper(l.asin) = upper(btrim(new.asin)) order by l.id limit 1),
      (select p.id from products p where lower(btrim(p.name)) = lower(btrim(new.name)) order by p.active desc, p.id limit 1));
  end if;
  if new.product_id is not null and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id) then
    if exists (select 1 from margin_products o where o.product_id = new.product_id and o.id <> coalesce(new.id, -1)) then
      raise exception 'This product already has a margin line: open that one instead.' using errcode = 'P0001';
    end if;
    new.cae_code := (select cae_code from products where id = new.product_id);
  elsif tg_op = 'INSERT' then
    if not is_system() then raise exception 'Choose the catalogue product (or create it) first.' using errcode = 'P0001'; end if;
    new.cae_code := cae_code(nextval('margin_cae_seq'));
  elsif new.product_id is null and old.product_id is not null and not is_system() then
    raise exception 'A margin line can''t be unlinked from its product.' using errcode = 'P0001';
  elsif new.cae_code is distinct from old.cae_code and not is_system() then
    raise exception 'The CAE ID can''t be changed.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger a_margin_cae_code on margin_products;
create trigger a_margin_cae_code before insert or update of cae_code, product_id on margin_products for each row execute function margin_cae_code();

-- saving a margin line keeps its catalogue product unless a new one is chosen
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
    update margin_products set product_id = coalesce((p ->> 'product_id')::bigint, product_id),   -- PRD-10: an update keeps its product name = p ->> 'name', asin = p ->> 'asin', fnsku = p ->> 'fnsku',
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

-- returns entered on screen must point to a catalogue product (the matching trigger runs first)
alter table returns add constraint returns_product_required check (product_id is not null or import_ref is not null);

grant execute on function cae_number(text) to authenticated;
