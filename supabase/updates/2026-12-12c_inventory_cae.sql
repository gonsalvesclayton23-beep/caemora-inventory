-- ============================================================================================================
-- 12 Dec 2026 (third update that day) — INV-09: Inventory shows each product's CAE ID.
-- Paste the whole file into the Supabase SQL editor and press Run. Run it once, after 2026-12-12b_costs_boxes_clear.sql.
-- It only changes how Inventory reads products; no data changes.
-- ============================================================================================================

-- 12 Dec 2026 (third): INV-09 the CAE ID (and parent) beside each product in Inventory. The view keeps its columns and adds two at the end.
create or replace view v_inventory with (security_invoker = true) as
with last_count as (
  select distinct on (product_id) product_id, id, qty, session_id from stock_events where kind = 'count' order by product_id, id desc
), since as (
  select e.product_id, sum(e.qty)::integer as received
    from stock_events e left join last_count lc on lc.product_id = e.product_id
   where e.kind in ('delivery', 'delivery_correction', 'return') and (lc.id is null or e.id > lc.id)
   group by e.product_id
), last_buy as (
  select distinct on (product_id) product_id, vendor_name, unit_price, currency, invoice_date, period_month
    from v_purchase_lines where unit_price is not null order by product_id, period_month desc, id desc
), base as (
  select p.id as product_id, p.name, p.cae_code, p.parent_name, lc.qty as counted, cs.counted_on, cs.counted_by, coalesce(s.received, 0) as received_since,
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
       b.cae_code, b.parent_name
  from base b;
-- the reorder list is the same view's rows to reorder: it takes the new columns too
create or replace view v_reorder_list with (security_invoker = true) as
select * from v_inventory where status in ('reorder', 'on_order');
grant select on v_inventory, v_reorder_list to authenticated;
