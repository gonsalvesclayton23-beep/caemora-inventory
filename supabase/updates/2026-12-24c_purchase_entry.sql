-- =====================================================================================================================
-- CIMS update, 19 Dec 2026: New purchase can buy a variant (PUR-21); price and courier are typed, and a figure that isn't the
-- Products catalogue's needs a reason and is flagged "Not as agreed in the catalogue" (PUR-22); raising "Sent" on a box raises
-- its purchase line when the line is all in that box (PUR-25).
-- Run AFTER 2026-12-24b_amazon_id_lock.sql. Paste the whole file into Supabase -> SQL Editor -> New query and press Run,
-- once. Existing purchases are not changed. Running it again does no harm.
-- =====================================================================================================================
-- 19 Dec 2026: PUR-21 a variant is bought directly (no longer only its parent; was PRD-25 AC1).
-- PUR-22 price and courier are typed on New purchase (filled in from the catalogue); a figure that isn't the catalogue's needs a
-- reason, kept on the line, and raises the "Not as agreed in the catalogue" flag. A saved line's price stays locked (PUR-19).
-- PUR-25 raising "Sent" on a box raises the purchase line too, when the line is all in that box.

-- PUR-21
drop trigger if exists a3_parent_only on purchase_lines;
drop function if exists purchase_line_parent_only();

-- PUR-22
alter table purchase_lines add column if not exists catalogue_reason text;
comment on column purchase_lines.catalogue_reason is 'PUR-22: why the price or courier per unit is not the Products catalogue''s agreed figure';
insert into settings (key, value, description) values
  ('catalogue_reason_from', to_jsonb(now()), 'Purchases entered from this moment need a reason when the price or courier is not the catalogue''s')
on conflict (key) do nothing;

create or replace function not_as_agreed_text(p products, p_currency text) returns text language sql stable set search_path = public as $$
  select case
    when p.agreed_unit_price is null or p.agreed_courier_per_unit is null then 'no agreed cost'
    when p.agreed_price_currency::text <> p_currency or p.agreed_courier_currency::text <> p_currency
      then 'agreed in ' || case p.agreed_price_currency::text when 'INR' then '₹' when 'GBP' then '£' when 'USD' then '$' else p.agreed_price_currency::text end || ' only'
    else fmt_money(p.agreed_unit_price, p.agreed_price_currency) || ' + ' || fmt_money(p.agreed_courier_per_unit, p.agreed_courier_currency)
  end
$$;

create or replace function line_not_as_agreed(l purchase_lines) returns boolean language sql stable set search_path = public as $$
  select coalesce((select p.agreed_unit_price is null or p.agreed_courier_per_unit is null
                       or p.agreed_price_currency::text <> l.currency::text or p.agreed_courier_currency::text <> l.currency::text
                       or l.unit_price is distinct from p.agreed_unit_price or coalesce(l.courier_per_unit, 0) <> p.agreed_courier_per_unit
                     from products p where p.id = l.product_id), false)
$$;

create or replace function catalogue_reason_required() returns trigger language plpgsql set search_path = public as $$
begin
  new.catalogue_reason := nullif(btrim(coalesce(new.catalogue_reason, '')), '');
  if new.catalogue_reason is not null or auth.uid() is null or is_importing() or new.category <> 'stock' or new.product_id is null then return new; end if;
  -- new purchases from the checks' start; on a saved line only when a reason is being taken away
  if tg_op = 'INSERT' and now() < coalesce((select (value #>> '{}')::timestamptz from settings where key = 'catalogue_reason_from'), now()) then return new; end if;
  if tg_op = 'UPDATE' and old.catalogue_reason is null then return new; end if;
  if line_not_as_agreed(new) then
    raise exception '%: the price or courier is not as agreed in the Products catalogue: give a reason.',
      (select name from products where id = new.product_id) using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists a2_catalogue_reason on purchase_lines;
create trigger a2_catalogue_reason before insert or update of catalogue_reason on purchase_lines
  for each row execute function catalogue_reason_required();

create or replace function catalogue_flag_on_line() returns trigger language plpgsql security definer set search_path = public as $$
declare p products;
begin
  if is_importing() then return null; end if;
  select * into p from products where id = new.product_id;
  perform set_flag('not_as_agreed', 'warning', 'purchase_lines', new.id, new.period_month, new.company_code,
    new.catalogue_reason is not null and p.id is not null,
    format('%s: %s + %s courier per unit is not as agreed in the Products catalogue (%s). Reason: %s', p.name,
           fmt_money(new.unit_price, new.currency), fmt_money(coalesce(new.courier_per_unit, 0), new.currency),
           not_as_agreed_text(p, new.currency::text), new.catalogue_reason),
    jsonb_build_object('agreed_price', p.agreed_unit_price, 'agreed_courier', p.agreed_courier_per_unit, 'agreed_currency', p.agreed_price_currency,
                       'price', new.unit_price, 'courier', new.courier_per_unit, 'reason', new.catalogue_reason));
  return null;
end $$;
drop trigger if exists y_catalogue_flag on purchase_lines;
create trigger y_catalogue_flag after insert or update of catalogue_reason, unit_price, courier_per_unit, currency, product_id, period_month, company_code
  on purchase_lines for each row execute function catalogue_flag_on_line();

-- PUR-25
create or replace function line_follows_box() returns trigger language plpgsql set search_path = public as $$
declare line purchase_lines; n integer; was text;
begin
  if new.qty <= old.qty or flag_on('items_from_line') or is_importing() or new.purchase_line_id <> old.purchase_line_id then return new; end if;
  select * into line from purchase_lines where id = new.purchase_line_id;
  select count(*) into n from shipment_items where purchase_line_id = new.purchase_line_id;
  -- only a line that is all in this one box: otherwise the units go in from what is left (PUR-06)
  if n <> 1 or old.qty <> line.qty or new.qty <= line.qty then return new; end if;
  was := current_setting('app.items_sync', true);
  perform set_config('app.items_sync', 'on', true);
  update purchase_lines set qty = new.qty where id = line.id;
  perform set_config('app.items_sync', coalesce(was, 'off'), true);
  return new;
end $$;
drop trigger if exists a0_line_follows_box on shipment_items;
create trigger a0_line_follows_box before update of qty on shipment_items for each row execute function line_follows_box();
