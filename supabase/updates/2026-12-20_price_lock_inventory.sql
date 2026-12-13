-- CIMS update, 20 Dec 2026: purchase price and courier locked in the database (PUR-19); time of the last count on Inventory (INV-13).
-- Paste all of this into Supabase -> SQL Editor -> New query and Run, once.

-- 20 Dec 2026: PUR-19 a purchase line's price and courier per unit (and currency) are locked in the database too, not only on
-- screen: they come from the Products catalogue when the purchase is saved and can't be changed afterwards, by anyone.
-- INV-13: the Inventory list shows the time of the last count, not just its date.

create function purchase_line_price_lock() returns trigger language plpgsql set search_path = public as $$
begin
  if (new.unit_price, new.courier_per_unit, new.currency) is distinct from (old.unit_price, old.courier_per_unit, old.currency) then
    raise exception 'Price and courier per unit come from the Products catalogue and can''t be changed on a purchase. Change the product''s agreed cost in the Products catalogue.';
  end if;
  return new;
end $$;
-- after b_period_lock, so a settled month still says so first
create trigger b_price_lock before update on purchase_lines for each row execute function purchase_line_price_lock();

-- INV-13: the same view with the time the last count was saved (counted_at) added at the end
create or replace view v_inventory with (security_invoker = true) as
with last_count as (
  select distinct on (product_id) product_id, id, qty, session_id, created_at from stock_events where kind = 'count' order by product_id, id desc
), since as (
  select e.product_id, sum(e.qty)::integer as received
    from stock_events e left join last_count lc on lc.product_id = e.product_id
   where e.kind in ('delivery', 'delivery_correction', 'return') and (lc.id is null or e.id > lc.id)
   group by e.product_id
), last_buy as (
  select distinct on (product_id) product_id, vendor_name, unit_price, currency, invoice_date, period_month
    from v_purchase_lines where unit_price is not null order by product_id, period_month desc, id desc
), base as (
  select p.id as product_id, p.name, p.cae_code, p.parent_name, lc.qty as counted, cs.counted_on, cs.counted_by, lc.created_at as counted_at, coalesce(s.received, 0) as received_since,
         case when lc.id is null and s.received is null then null else coalesce(lc.qty, 0) + coalesce(s.received, 0) end as stock,
         coalesce(lc.session_id = (select max(id) from count_sessions), false) as in_last_count,
         ii.reorder_level, ii.reorder_qty, ii.on_order_ref, ii.on_order_date, ii.on_order_by,
         lb.vendor_name as last_supplier, lb.unit_price as last_price, lb.currency as last_price_currency,
         ii.owner_colleague_id
    from products p
    left join last_count lc on lc.product_id = p.id
    left join count_sessions cs on cs.id = lc.session_id
    left join since s on s.product_id = p.id
    left join inventory_items ii on ii.product_id = p.id
    left join last_buy lb on lb.product_id = p.id
   where p.active and p.category = 'stock'
)
select b.product_id, b.name, b.counted, b.counted_on, b.counted_by, b.received_since, b.stock, b.in_last_count,
       b.reorder_level, b.reorder_qty, b.on_order_ref, b.on_order_date, b.on_order_by, b.last_supplier, b.last_price, b.last_price_currency,
       person_name(b.counted_by) as counted_by_name, person_name(b.on_order_by) as on_order_by_name,
       case when b.counted is null then 'not_counted'
            when b.reorder_level is not null and b.stock <= b.reorder_level then case when b.on_order_ref is not null then 'on_order' else 'reorder' end
            else 'ok' end as status,
       b.owner_colleague_id as owner_id, colleague_name(b.owner_colleague_id) as owner_name,
       b.cae_code, b.parent_name, b.counted_at
  from base b;
grant select on v_inventory to authenticated;
