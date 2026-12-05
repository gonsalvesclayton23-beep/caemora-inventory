-- Update for the live project (6 Dec 2026): SUP-01..SUP-04 Supplier checks: box weight, courier per box and per kg,
-- courier per product by month, the courier's own invoice per box, and a reason for every courier or price increase.
-- Run AFTER 2026-12-05_refunds_and_losses.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'column "weight_kg" of relation "shipments" already exists', it has already been applied: nothing to do.
-- Nothing already entered changes: older boxes have no weight (23 kg is assumed and marked so).

-- SUP-01..SUP-04: supplier checks. The courier is billed per box (a box can't go over 23 kg); the supplier spreads each
-- box's bill over the products in it as "courier per unit". Spreading can move a product's courier up or down, but it
-- can't change what a box costs per kg: only a real change in the courier's rate can. So:
--   SUP-01: each box has a weight; the courier charged on a box (units × courier per unit, split lines included) ÷ weight
--           = courier per kg, compared with that supplier's usual (median of the 3 months before). Admins only.
--   SUP-02: per product, courier per unit by month (ups, downs, extra paid against its first month). Admins only.
--   SUP-03: the courier's own bill, uploaded against the boxes it covers; bill vs charged (admins); "No courier invoice"
--           for boxes from a start date (a setting) after N days.
--   SUP-04: a courier or price higher than that supplier's last line for the product needs a reason, kept on the line.
-- The weight and the box's own ₹/kg are shown to whoever enters the box; comparisons and totals are for admins only.

insert into settings (key, value, description) values
  ('assumed_box_weight_kg', '23', 'Supplier checks: weight (kg) used for a box with no weight entered (shown as "assumed")'),
  ('courier_usual_months', '3', 'Supplier checks: a box''s courier per kg is compared with the median of this many months before it'),
  ('courier_invoice_from', '"2027-01-01"', 'Supplier checks: boxes sent from this date need the courier''s invoice'),
  ('courier_invoice_days', '14', 'Supplier checks: days after a box is sent before "No courier invoice"'),
  ('increase_reason_from', '"2027-01-01"', 'Supplier checks: purchases from this month need a reason when the courier or price is higher than last time')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- SUP-01: box weight
alter table shipments add column weight_kg numeric(6, 2) check (weight_kg > 0 and weight_kg <= 100);
comment on column shipments.weight_kg is 'SUP-01: the box''s weight as sent (from the waybill), kg';

-- every screen that creates a box asks for its weight (required there); imports and older boxes have none ("assumed")

-- the weight may be corrected in a settled month (it is not a money change)
create or replace function receipt_columns(p_table text) returns text[] language sql immutable as $$
  select case p_table
    when 'shipments' then array['status', 'received_on', 'received_by', 'tracking_no', 'courier', 'notes', 'updated_at', 'destination', 'weight_kg']
    when 'purchase_lines' then array['defective_qty', 'short_qty', 'received_qty', 'checked_by', 'remarks', 'remarks_2',
                                     'amazon_case_id', 'reimbursement_id', 'reimbursed_gbp', 'updated_at', 'updated_by',
                                     'courier_total', 'goods_total', 'line_total', 'shipment_id']
    else array[]::text[] end
$$;

-- put_in_box: a new box carries its weight
create or replace function put_in_box(p_lines jsonb, p_shipment bigint, p_new jsonb) returns bigint
language plpgsql set search_path = public as $$
declare sid bigint := p_shipment; l jsonb; existing shipment_items; d date; left_qty integer; line_qty integer;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Tick at least one line.' using errcode = 'P0001';
  end if;
  if sid is null then
    d := coalesce(nullif(p_new ->> 'created_on', '')::date, (now() at time zone 'Europe/London')::date);
    insert into shipments (period_month, company_code, channel, box_no, amazon_shipment_id, tracking_no, courier, created_on, status, weight_kg)
    values (d, nullif(p_new ->> 'company_code', ''),
            coalesce(nullif(p_new ->> 'channel', ''), case when nullif(p_new ->> 'amazon_shipment_id', '') is not null then 'FBA' else 'FBM' end)::sales_channel,
            nullif(p_new ->> 'box_no', ''), upper(nullif(p_new ->> 'amazon_shipment_id', '')), nullif(p_new ->> 'tracking_no', ''),
            nullif(p_new ->> 'courier', ''), d, 'in_transit', nullif(p_new ->> 'weight_kg', '')::numeric)
    returning id into sid;
  end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    if coalesce((l ->> 'qty')::int, 0) <= 0 then continue; end if;
    select pl.qty - coalesce((select sum(qty) from shipment_items where purchase_line_id = pl.id), 0), pl.qty
      into left_qty, line_qty from purchase_lines pl where pl.id = (l ->> 'line_id')::bigint;
    if (l ->> 'qty')::int > left_qty then
      raise exception 'Only % of % units are left to put in a box.', greatest(left_qty, 0), line_qty using errcode = 'P0001';
    end if;
    select * into existing from shipment_items where shipment_id = sid and purchase_line_id = (l ->> 'line_id')::bigint;
    if existing.id is not null then
      update shipment_items set qty = qty + (l ->> 'qty')::int where id = existing.id;
    else
      insert into shipment_items (shipment_id, purchase_line_id, qty) values (sid, (l ->> 'line_id')::bigint, (l ->> 'qty')::int);
    end if;
  end loop;
  return sid;
end $$;

-- SUP-01 AC2/AC3: the courier charged on each box, per currency: every line in it (split lines by their units in this box)
create view v_box_courier with (security_invoker = true) as
with c as (
  select i.shipment_id, pl.currency, pl.vendor_id, sum(i.qty)::integer as units, count(distinct pl.product_id)::integer as products,
         round(sum(i.qty * coalesce(pl.unit_price, 0)), 2) as goods, round(sum(i.qty * pl.courier_per_unit), 2) as courier
    from shipment_items i join purchase_lines pl on pl.id = i.purchase_line_id
   group by 1, 2, 3
), b as (
  select shipment_id, currency, sum(units)::integer as units, sum(products)::integer as products, sum(goods) as goods, sum(courier) as courier,
         array_agg(vendor_id order by courier desc, vendor_id) as vendor_ids
    from c group by 1, 2
)
select s.id as shipment_id, s.company_code, s.status, s.created_on, date_trunc('month', coalesce(s.created_on, s.period_month))::date as month,
       coalesce(s.amazon_shipment_id || coalesce(' box ' || s.box_no, ''), 'Box ' || s.box_no, 'Box #' || s.id) as box_label,
       b.currency, b.units, b.products, b.goods, b.courier, b.vendor_ids[1] as vendor_id,
       case when cardinality(b.vendor_ids) = 1 then v.name else v.name || ' + ' || (cardinality(b.vendor_ids) - 1) || ' more' end as vendor_name,
       s.weight_kg, coalesce(s.weight_kg, setting_num('assumed_box_weight_kg', 23)) as weight_used, s.weight_kg is null as weight_assumed,
       round(b.courier / coalesce(s.weight_kg, setting_num('assumed_box_weight_kg', 23)), 2) as courier_per_kg,
       case when b.goods > 0 then round(b.courier / b.goods * 100, 1) end as courier_pct_goods
  from b join shipments s on s.id = b.shipment_id join vendors v on v.id = b.vendor_ids[1];
grant select on v_box_courier to authenticated;

-- SUP-01 AC4/AC5: for admins, each box against its supplier's usual courier per kg (median of the months before)
create view v_supplier_boxes with (security_invoker = true) as
select x.*, u.usual_per_kg, u.usual_boxes,
       case when u.usual_per_kg > 0 then round((x.courier_per_kg - u.usual_per_kg) / u.usual_per_kg * 100, 1) end as vs_usual_pct
  from v_box_courier x
  left join lateral (
    select round(percentile_cont(0.5) within group (order by y.courier_per_kg)::numeric, 2) as usual_per_kg, count(*)::integer as usual_boxes
      from v_box_courier y
     where y.vendor_id = x.vendor_id and y.currency = x.currency and y.courier > 0
       and y.month < x.month and y.month >= (x.month - make_interval(months => setting_num('courier_usual_months', 3)::int))::date
  ) u on true
 where is_admin();
grant select on v_supplier_boxes to authenticated;

-- ---------------------------------------------------------------- SUP-02: courier and price per product, by month (admins)
alter table purchase_lines add column increase_reason text;
comment on column purchase_lines.increase_reason is 'SUP-04: why the courier or price is higher than this supplier''s last line for the product';

create view v_supplier_product_months with (security_invoker = true) as
select pl.vendor_id, v.name as vendor_name, pl.product_id, p.name as product_name, p.cae_code, pl.currency, pl.period_month as month,
       sum(pl.qty)::integer as units, count(*)::integer as lines,
       round(sum(pl.qty * coalesce(pl.unit_price, 0)) / nullif(sum(pl.qty), 0), 4) as price,
       round(sum(pl.qty * pl.courier_per_unit) / nullif(sum(pl.qty), 0), 4) as courier,
       min(pl.courier_per_unit) as courier_min, max(pl.courier_per_unit) as courier_max,
       round(sum(pl.qty * coalesce(pl.unit_price, 0)), 2) as goods, round(sum(pl.qty * pl.courier_per_unit), 2) as courier_total,
       string_agg(distinct nullif(btrim(pl.increase_reason), ''), ' · ') as reasons
  from purchase_lines pl join vendors v on v.id = pl.vendor_id join products p on p.id = pl.product_id
 where pl.category = 'stock' and pl.qty > 0 and is_admin()
 group by 1, 2, 3, 4, 5, 6, 7;
grant select on v_supplier_product_months to authenticated;

-- ---------------------------------------------------------------- SUP-04: a reason for an increase
-- this supplier's previous line for the product, in the same currency (by month, then the order entered)
create function previous_line_cost(p_vendor bigint, p_product bigint, p_currency currency_code, p_month date, p_id bigint)
returns table (unit_price numeric, courier_per_unit numeric, invoice_no text, period_month date)
language sql stable security definer set search_path = public as $$
  select pl.unit_price, pl.courier_per_unit, pl.invoice_no, pl.period_month from purchase_lines pl
   where pl.vendor_id = p_vendor and pl.product_id = p_product and pl.currency = p_currency and pl.id <> coalesce(p_id, -1)
     and pl.category = 'stock' and (pl.period_month, pl.id) < (p_month, coalesce(p_id, 9223372036854775807))
   order by pl.period_month desc, pl.id desc limit 1
$$;
grant execute on function previous_line_cost(bigint, bigint, currency_code, date, bigint) to authenticated;

create function increase_reason_required() returns trigger language plpgsql security definer set search_path = public as $$
declare prev record; what text;
begin
  if auth.uid() is null or is_importing() or new.category <> 'stock'
     or new.period_month < coalesce((select (value #>> '{}')::date from settings where key = 'increase_reason_from'), '2027-01-01') then return new; end if;
  if tg_op = 'UPDATE' and (new.unit_price, new.courier_per_unit) is not distinct from (old.unit_price, old.courier_per_unit) then return new; end if;
  if nullif(btrim(coalesce(new.increase_reason, '')), '') is not null then return new; end if;
  select * into prev from previous_line_cost(new.vendor_id, new.product_id, new.currency, new.period_month, new.id);
  if not found then return new; end if;
  if new.courier_per_unit > prev.courier_per_unit then
    what := format('Courier is up from %s to %s', to_char(prev.courier_per_unit, 'FM999,990.##'), to_char(new.courier_per_unit, 'FM999,990.##'));
  elsif coalesce(new.unit_price, 0) > coalesce(prev.unit_price, 0) and prev.unit_price is not null then
    what := format('Price is up from %s to %s', to_char(prev.unit_price, 'FM999,990.##'), to_char(new.unit_price, 'FM999,990.##'));
  end if;
  if what is not null then
    raise exception '% for %, since invoice % (%): give a reason.', what, (select name from products where id = new.product_id),
      coalesce(prev.invoice_no, 'with no number'), to_char(prev.period_month, 'Mon YYYY') using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger a2_increase_reason before insert or update on purchase_lines for each row execute function increase_reason_required();

-- ---------------------------------------------------------------- SUP-03: the courier's own invoice
create table courier_invoices (
  id            bigint generated always as identity primary key,
  vendor_id     bigint references vendors (id),
  courier       text,
  invoice_no    text not null,
  invoice_date  date not null,
  amount        numeric(14, 2) not null check (amount > 0),
  currency      currency_code not null default 'INR',
  storage_path  text unique,                     -- in the private "invoices" bucket
  file_name     text,
  notes         text,
  created_by    uuid references auth.users (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table courier_invoice_boxes (
  invoice_id   bigint not null references courier_invoices (id) on delete cascade,
  shipment_id  bigint not null references shipments (id) on delete cascade,
  primary key (invoice_id, shipment_id)
);
create index courier_invoice_boxes_box_idx on courier_invoice_boxes (shipment_id);
alter table courier_invoices enable row level security;
alter table courier_invoice_boxes enable row level security;
create policy read_all on courier_invoices for select to authenticated using (is_active_user());
create policy staff_insert on courier_invoices for insert to authenticated with check (is_staff());
create policy staff_update on courier_invoices for update to authenticated using (is_staff()) with check (is_staff());
create policy admin_delete on courier_invoices for delete to authenticated using (is_admin());
create policy read_all on courier_invoice_boxes for select to authenticated using (is_active_user());
create policy staff_write on courier_invoice_boxes for insert to authenticated with check (is_staff());
create policy staff_delete on courier_invoice_boxes for delete to authenticated using (is_staff());
grant select, insert, update, delete on courier_invoices, courier_invoice_boxes to authenticated;
create trigger z_audit after insert or update or delete on courier_invoices for each row execute function write_audit();
create trigger z_audit after insert or delete on courier_invoice_boxes for each row execute function write_audit();

create view v_courier_invoices with (security_invoker = true) as
select ci.*, v.name as vendor_name, person_name(ci.created_by) as uploaded_by_name,
       (select count(*) from courier_invoice_boxes b where b.invoice_id = ci.id)::integer as boxes
  from courier_invoices ci left join vendors v on v.id = ci.vendor_id;
grant select on v_courier_invoices to authenticated;

-- SUP-03 AC2: bill against what was charged on its boxes (same currency), admins only
create view v_courier_invoice_check with (security_invoker = true) as
select ci.id, ci.invoice_no, ci.invoice_date, ci.courier, ci.amount, ci.currency, ci.vendor_name, ci.boxes, ci.storage_path, ci.file_name,
       coalesce(ch.charged, 0) as charged, coalesce(ch.charged, 0) - ci.amount as difference,
       case when ci.amount > 0 then round((coalesce(ch.charged, 0) - ci.amount) / ci.amount * 100, 1) end as difference_pct,
       ch.weight_kg, ch.weight_assumed
  from v_courier_invoices ci
  left join lateral (
    select sum(x.courier) as charged, sum(x.weight_used) as weight_kg, bool_or(x.weight_assumed) as weight_assumed
      from courier_invoice_boxes b join v_box_courier x on x.shipment_id = b.shipment_id and x.currency = ci.currency
     where b.invoice_id = ci.id
  ) ch on true
 where is_admin();
grant select on v_courier_invoice_check to authenticated;

-- SUP-03 AC3: "No courier invoice": a box from an Indian (₹) supplier, sent on or after the start date, still without one N days later
create function refresh_courier_invoice_flag(p_box bigint, p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, london_today()); s shipments; n int := setting_num('courier_invoice_days', 14)::int;
        from_d date := coalesce((select (value #>> '{}')::date from settings where key = 'courier_invoice_from'), '2027-01-01'); inr boolean;
begin
  select * into s from shipments where id = p_box;
  if not found then return; end if;
  select exists (select 1 from shipment_items i join purchase_lines pl on pl.id = i.purchase_line_id where i.shipment_id = s.id and pl.currency = 'INR')
    into inr;
  perform set_flag('no_courier_invoice', 'warning', 'shipments', s.id, s.period_month, s.company_code,
    inr and s.status <> 'cancelled' and s.created_on is not null and s.created_on >= from_d and t > s.created_on + n
      and not exists (select 1 from courier_invoice_boxes b where b.shipment_id = s.id),
    format('No courier invoice after %s days: %s', n, coalesce(s.amazon_shipment_id || coalesce(' box ' || s.box_no, ''), 'box ' || s.box_no, 'box #' || s.id)));
end $$;

create function refresh_courier_invoice_flags(p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r record; from_d date := coalesce((select (value #>> '{}')::date from settings where key = 'courier_invoice_from'), '2027-01-01');
begin
  for r in select id from shipments where created_on >= from_d
           union select entity_id from flags where rule = 'no_courier_invoice' and status <> 'resolved' loop
    perform refresh_courier_invoice_flag(r.id, p_today);
  end loop;
end $$;
grant execute on function refresh_courier_invoice_flags(date) to authenticated;

create function courier_invoice_box_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform refresh_courier_invoice_flag(case when tg_op = 'DELETE' then old.shipment_id else new.shipment_id end);
  return null;
end $$;
create trigger y_courier_invoice_box after insert or delete on courier_invoice_boxes for each row execute function courier_invoice_box_changed();

insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('no_courier_invoice', 'No courier invoice', true, 'entered_by', true)
on conflict (rule) do nothing;

create or replace function refresh_daily_checks() returns void language plpgsql security definer set search_path = public as $$
begin
  perform refresh_count_overdue();
  perform refresh_dispatch_flags();
  perform refresh_shipment_link_flags();
  perform refresh_return_flags();
  perform refresh_courier_invoice_flags();
end $$;
