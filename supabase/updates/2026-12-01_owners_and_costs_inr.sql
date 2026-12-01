-- Update for the live project (1 Dec 2026): INV-08 product owners ("Contact for reorder") and OPX-04 operating costs in £ and ₹.
-- Run AFTER 2026-12-01_operating_costs.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'column "owner_colleague_id" of relation "inventory_items" already exists', it has already been applied: nothing to do.
-- £ costs already entered take their day's rate for the ₹ figure; nothing else changes.

-- INV-08: each product can have an owner (anyone in the company, from the colleagues list): the person to contact to reorder it.
-- Everyone signed in sees the owner's name (only the name: the colleagues list and pay stay admin-only). An admin sets it.
alter table inventory_items add column owner_colleague_id bigint references colleagues (id) on delete set null;

-- just a colleague's name, for screens everyone can open
create function colleague_name(p_id bigint) returns text language sql stable security definer set search_path = public as $$
  select name from colleagues where id = p_id and is_active_user()
$$;

-- new columns go at the end of the views
create or replace view v_inventory with (security_invoker = true) as
with last_count as (
  select distinct on (product_id) product_id, id, qty, session_id from stock_events where kind = 'count' order by product_id, id desc
), since as (
  select e.product_id, sum(e.qty)::integer as received
    from stock_events e left join last_count lc on lc.product_id = e.product_id
   where e.kind in ('delivery', 'delivery_correction') and (lc.id is null or e.id > lc.id)
   group by e.product_id
), last_buy as (
  select distinct on (product_id) product_id, vendor_name, unit_price, currency, invoice_date, period_month
    from v_purchase_lines where unit_price is not null order by product_id, period_month desc, id desc
), base as (
  select p.id as product_id, p.name, lc.qty as counted, cs.counted_on, cs.counted_by, coalesce(s.received, 0) as received_since,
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
       b.owner_colleague_id as owner_id, colleague_name(b.owner_colleague_id) as owner_name
  from base b;
create or replace view v_reorder_list with (security_invoker = true) as
select * from v_inventory where status in ('reorder', 'on_order');
grant select on v_inventory, v_reorder_list to authenticated;

-- the shared reorder case says who to contact
create or replace function refresh_reorder_flag(p_product bigint) returns void
language plpgsql security definer set search_path = public as $$
declare r v_inventory; low boolean;
begin
  select * into r from v_inventory where product_id = p_product;
  if not found then
    perform set_flag('reorder_needed', 'warning', 'products', p_product, null, null, false, '');
    return;
  end if;
  low := r.counted is not null and r.reorder_level is not null and r.stock <= r.reorder_level;
  perform set_flag('reorder_needed', 'warning', 'products', p_product, null, null, low,
    format('Reorder needed: %s, stock %s%s%s', r.name, r.stock, coalesce(', order ' || r.reorder_qty, ''),
           coalesce('. Contact for reorder: ' || (select name from colleagues where id = r.owner_id), '')));
  -- an open case follows the flag's wording (e.g. when the owner changes)
  update cases set title = (select message from flags where rule = 'reorder_needed' and entity_type = 'products' and entity_id = p_product),
                   updated_at = now()
   where rule = 'reorder_needed' and entity_type = 'products' and entity_id = p_product and status <> 'resolved' and low;
  if not low and r.on_order_ref is not null then
    update inventory_items set on_order_ref = null, on_order_date = null, on_order_by = null, on_order_at = null, updated_at = now()
     where product_id = p_product;
  end if;
end $$;

-- INV-08 AC1: an admin sets (or clears) a product's owner; kept in the Audit log
create function set_product_owner(p_product bigint, p_colleague bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only an admin can set the product owner.' using errcode = 'P0001'; end if;
  if p_colleague is not null and not exists (select 1 from colleagues where id = p_colleague) then
    raise exception 'Choose someone from the colleagues list.' using errcode = 'P0001';
  end if;
  insert into inventory_items (product_id, owner_colleague_id) values (p_product, p_colleague)
  on conflict (product_id) do update set owner_colleague_id = p_colleague, updated_at = now();
  perform refresh_reorder_flag(p_product);
end $$;
grant execute on function set_product_owner(bigint, bigint), colleague_name(bigint) to authenticated;

-- OPX-04: every cost in ₹ as well. A £ cost locks the day's rate of the date paid too (as ₹ costs do), so its ₹ figure
-- never moves; before daily rates began the month's rate is used.
create or replace function operating_cost_before() returns trigger language plpgsql security definer set search_path = public as $$
declare r daily_fx_rates;
begin
  new.month := date_trunc('month', new.paid_on)::date;
  if tg_op = 'UPDATE' then
    new.entered_by := old.entered_by; new.entered_at := old.entered_at;
    new.updated_by := auth.uid(); new.updated_at := now();
  end if;
  if tg_op = 'INSERT' or new.paid_on is distinct from old.paid_on or new.currency is distinct from old.currency then
    new.fx_inr_per_gbp := null; new.fx_rate_date := null;
    if new.paid_on >= daily_fx_from() then
      r := daily_rate_for(new.paid_on);
      new.fx_inr_per_gbp := r.inr_per_gbp; new.fx_rate_date := r.rate_date;
    end if;
  end if;
  return new;
end $$;
-- £ costs already entered take their day's rate (a quiet fix: not a change anyone made)
alter table operating_costs disable trigger user;
update operating_costs oc set (fx_inr_per_gbp, fx_rate_date) = (select r.inr_per_gbp, r.rate_date from daily_rate_for(oc.paid_on) r)
 where oc.currency = 'GBP' and oc.fx_inr_per_gbp is null and oc.paid_on >= daily_fx_from()
   and exists (select 1 from daily_fx_rates d where d.rate_date <= oc.paid_on);
alter table operating_costs enable trigger user;

create or replace view v_operating_costs with (security_invoker = true) as
select oc.*, cc.label as category_label, co.name as colleague_name, c.name as company_name,
       case oc.currency when 'INR' then coalesce(oc.fx_inr_per_gbp, m.rate) end as inr_per_gbp,
       case when oc.currency = 'GBP' then null when oc.fx_inr_per_gbp is not null then 'daily' else 'monthly' end as fx_basis,
       case oc.currency when 'GBP' then oc.amount else round(oc.amount / coalesce(oc.fx_inr_per_gbp, m.rate), 2) end as amount_gbp,
       person_name(oc.entered_by) as entered_by_name, person_name(oc.updated_by) as updated_by_name,
       case oc.currency when 'INR' then oc.amount else round(oc.amount * coalesce(oc.fx_inr_per_gbp, m.rate), 2) end as amount_inr,
       coalesce(oc.fx_inr_per_gbp, m.rate) as inr_per_gbp_used
  from operating_costs oc
  join cost_categories cc on cc.code = oc.category
  left join colleagues co on co.id = oc.colleague_id
  join companies c on c.code = oc.company_code
  cross join lateral (select coalesce((select f.inr_per_gbp from fx_rates f where f.month <= oc.month order by f.month desc limit 1),
                                      setting_num('default_inr_per_gbp', 125)) as rate) m;
grant select on v_operating_costs to authenticated;
