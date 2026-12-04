-- Update for the live project (4 Dec 2026): RET-06 Amazon removal orders (products, parcels, disposal and liquidation) and
-- RET-07 customer refunds (refund type, date, return postage; returnless refunds; SAFE-T claim / eBay case).
-- Run AFTER 2026-12-04_catalogue_cae.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says 'relation "removal_orders" already exists', it has already been applied: nothing to do.
-- Removals already entered become one-product removal orders; nothing else changes.

-- RET-06: Amazon removal orders are not like customer returns. One removal order covers several products (FNSKUs), each with
-- requested, cancelled, disposed and shipped quantities and Amazon's sellable/unsellable marking; it can arrive in several
-- shipments (each with its own tracking). Disposal and Liquidation orders never arrive: they go straight to losses.
-- Two checks: "Removal still in process" (nothing shipped X days after the request) and "Removal shipped, not received"
-- (Raise Amazon case). Amazon cases are due before Amazon's claim window closes (a setting).
-- RET-07: customer returns record how the buyer was refunded (after inspection, refund on first scan, returnless refund),
-- the refund date and the return postage we paid; a returnless refund is a loss straight away. The platform claim is named
-- for the platform (SAFE-T claim on Amazon FBM, eBay case on eBay).

insert into settings (key, value, description) values
  ('removal_in_process_days', '60', 'Removals: days after the request with units still not shipped before "Removal still in process"'),
  ('amazon_claim_days', '60', 'Amazon: days to claim a reimbursement (check Seller Central); Amazon cases are due before this')
on conflict (key) do nothing;
insert into return_lists (kind, code, label, sort_order) values ('loss_reason', 'disposed_by_amazon', 'Disposed by Amazon', 10)
on conflict (kind, code) do nothing;

create table removal_orders (
  id                bigint generated always as identity primary key,
  company_code      text not null references companies (code),
  removal_order_id  text not null check (btrim(removal_order_id) <> ''),
  order_type        text not null default 'return' check (order_type in ('return', 'disposal', 'liquidation')),
  requested_on      date,
  notes             text,
  import_ref        text,
  created_by        uuid references profiles (id) default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_code, removal_order_id)
);

create table removal_lines (
  id               bigint generated always as identity primary key,
  order_id         bigint not null references removal_orders (id) on delete cascade,
  product_id       bigint references products (id),
  product_text     text,
  fnsku            text,
  asin             text,
  requested_qty    integer not null check (requested_qty > 0),
  cancelled_qty    integer not null default 0 check (cancelled_qty >= 0),
  disposed_qty     integer not null default 0 check (disposed_qty >= 0),       -- disposed or liquidated by Amazon
  disposition      text check (disposition in ('sellable', 'unsellable')),     -- Amazon's marking
  loss_reason      text,                                                       -- for the disposed units
  liquidation_gbp  numeric(12, 2) check (liquidation_gbp >= 0),               -- money Amazon paid for liquidated units
  loss_id          bigint references losses (id) on delete set null,
  import_ref       text,
  created_at       timestamptz not null default now(),
  constraint removal_line_product_required check (product_id is not null or import_ref is not null),
  constraint removal_line_quantities check (cancelled_qty + disposed_qty <= requested_qty)
);
create index removal_lines_order_idx on removal_lines (order_id);

alter table returns add column removal_line_id bigint references removal_lines (id) on delete set null,
                    add column refund_type text check (refund_type in ('after_inspection', 'first_scan', 'returnless')),
                    add column refund_on date,
                    add column return_postage_gbp numeric(12, 2) check (return_postage_gbp >= 0);
-- the returns view lists its columns when made, so it is made again to include the new ones
drop view v_returns;
create view v_returns with (security_invoker = true) as
select r.*, return_status(r) as status, return_expected(r) as expected_qty,
       case when r.received_qty is null then null else greatest(return_expected(r) - r.received_qty, 0) end as short_qty,
       coalesce(p.name, r.product_text) as product_name, c.name as company_name,
       return_label('platform', r.platform) as platform_label, return_label('carrier', r.carrier) as carrier_label,
       (select track_url from return_lists where kind = 'carrier' and code = r.carrier) as track_url,
       coalesce(person_name(r.received_by), r.received_by_name) as received_by_display, person_name(r.created_by) as created_by_name,
       coalesce(r.tracking_date, r.removal_date, r.created_at::date) as return_date
  from returns r left join products p on p.id = r.product_id join companies c on c.code = r.company_code;
grant select on v_returns to authenticated;

alter table losses add column removal_line_id bigint references removal_lines (id) on delete set null;
alter table losses drop constraint losses_source_check;
alter table losses add constraint losses_source_check check (source in ('shipment_shortage', 'customer_return', 'amazon_removal', 'disposal', 'manual'));

-- the product on a removal line is matched like a return's (FNSKU, ASIN, name) when it isn't chosen
create function removal_line_before() returns trigger language plpgsql security definer set search_path = public as $$
declare oc text;
begin
  if new.product_id is null then
    select company_code into oc from removal_orders where id = new.order_id;
    if nullif(btrim(new.fnsku), '') is not null then
      select product_id into new.product_id from listings where upper(fnsku) = upper(btrim(new.fnsku)) order by (company_code = oc) desc, id limit 1;
    end if;
    if new.product_id is null and nullif(btrim(new.asin), '') is not null then
      select product_id into new.product_id from listings where upper(asin) = upper(btrim(new.asin)) order by (company_code = oc) desc, id limit 1;
    end if;
    if new.product_id is null and nullif(btrim(new.product_text), '') is not null then
      select id into new.product_id from products where lower(btrim(name)) = lower(btrim(new.product_text)) order by active desc, id limit 1;
    end if;
  end if;
  return new;
end $$;
create trigger b_removal_line before insert or update on removal_lines for each row execute function removal_line_before();
create function removal_order_touch() returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
create trigger b_removal_order_touch before update on removal_orders for each row execute function removal_order_touch();

alter table removal_orders enable row level security;
alter table removal_lines enable row level security;
create policy read_all on removal_orders for select to authenticated using (is_active_user());
create policy staff_insert on removal_orders for insert to authenticated with check (is_staff());
create policy staff_update on removal_orders for update to authenticated using (is_staff()) with check (is_staff());
create policy admin_delete on removal_orders for delete to authenticated using (is_admin());
create policy read_all on removal_lines for select to authenticated using (is_active_user());
create policy staff_insert on removal_lines for insert to authenticated with check (is_staff());
create policy staff_update on removal_lines for update to authenticated using (is_staff()) with check (is_staff());
create policy admin_delete on removal_lines for delete to authenticated using (is_admin());
grant select, insert, update, delete on removal_orders, removal_lines to authenticated;
create trigger z_audit after insert or update or delete on removal_orders for each row execute function write_audit();
create trigger z_audit after insert or update or delete on removal_lines for each row execute function write_audit();

-- each product: what was shipped and received (from its parcels) and what is still to ship
create view v_removal_lines with (security_invoker = true) as
select l.*, o.removal_order_id, o.company_code, o.order_type, o.requested_on,
       coalesce(p.name, l.product_text) as product_name, p.cae_code,
       coalesce(s.shipped, 0)::integer as shipped_qty, s.received::integer as received_qty, coalesce(s.parcels, 0)::integer as parcels,
       greatest(l.requested_qty - l.cancelled_qty - l.disposed_qty - coalesce(s.shipped, 0), 0)::integer as outstanding_qty
  from removal_lines l join removal_orders o on o.id = l.order_id left join products p on p.id = l.product_id
  left join lateral (select sum(coalesce(r.dispatched_qty, r.qty)) as shipped, sum(r.received_qty) as received, count(*) as parcels
                       from returns r where r.removal_line_id = l.id) s on true;
-- the order: Amazon's status worked out from its products (In process, Completed, Cancelled) and what has arrived
create view v_removal_orders with (security_invoker = true) as
select o.*, c.name as company_name, person_name(o.created_by) as created_by_name,
       t.products, t.requested, t.cancelled, t.disposed, t.shipped, t.received, t.outstanding, t.parcels,
       case when t.products = 0 then 'in_process'
            when t.cancelled = t.requested then 'cancelled'
            when t.outstanding = 0 then 'completed' else 'in_process' end as status
  from removal_orders o join companies c on c.code = o.company_code
  cross join lateral (select count(*)::integer as products, coalesce(sum(requested_qty), 0)::integer as requested, coalesce(sum(cancelled_qty), 0)::integer as cancelled,
                             coalesce(sum(disposed_qty), 0)::integer as disposed, coalesce(sum(shipped_qty), 0)::integer as shipped,
                             coalesce(sum(received_qty), 0)::integer as received, coalesce(sum(outstanding_qty), 0)::integer as outstanding,
                             coalesce(sum(parcels), 0)::integer as parcels
                        from v_removal_lines where order_id = o.id) t;
grant select on v_removal_lines, v_removal_orders to authenticated;

-- RET-06 AC1: a parcel of a removal order: one returns row per product in it (so each is received and actioned as before)
create function add_removal_shipment(p_order bigint, p_carrier text, p_tracking text, p_date date, p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare o removal_orders; x jsonb; l v_removal_lines; q integer; n integer := 0;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can add a shipment.' using errcode = 'P0001'; end if;
  select * into o from removal_orders where id = p_order;
  if not found then raise exception 'Removal order not found.' using errcode = 'P0001'; end if;
  if o.order_type <> 'return' then raise exception 'A % order doesn''t ship anything back.', o.order_type using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    q := coalesce((x ->> 'qty')::integer, 0);
    if q = 0 then continue; end if;
    select * into l from v_removal_lines where id = (x ->> 'line')::bigint and order_id = p_order;
    if not found then raise exception 'That product isn''t on this removal order.' using errcode = 'P0001'; end if;
    if q < 0 or q > l.outstanding_qty then
      raise exception '%: % is more than is left to ship (%).', l.product_name, q, l.outstanding_qty using errcode = 'P0001';
    end if;
    insert into returns (kind, company_code, product_id, product_text, fnsku, asin, qty, dispatched_qty, removal_order_id, removal_date,
                         carrier, tracking_no, tracking_date, removal_line_id, import_ref)
    values ('removal', o.company_code, l.product_id, l.product_text, l.fnsku, l.asin, q, q, o.removal_order_id, o.requested_on,
            nullif(p_carrier, ''), nullif(btrim(coalesce(p_tracking, '')), ''), p_date, l.id, l.import_ref);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Enter how many of each product are in this parcel.' using errcode = 'P0001'; end if;
  perform refresh_removal_order_flags(p_order);
  return n;
end $$;

-- RET-06 AC2: units disposed or liquidated by Amazon are a loss (at landed cost); liquidation money is a reimbursement
create function sync_removal_line_loss(p_line bigint) returns void
language plpgsql security definer set search_path = public as $$
declare l removal_lines; o removal_orders; gbp numeric; inr numeric; lid bigint;
begin
  select * into l from removal_lines where id = p_line;
  if not found then return; end if;
  select * into o from removal_orders where id = l.order_id;
  if l.disposed_qty = 0 or l.product_id is null then
    if l.loss_id is not null and not exists (select 1 from loss_reimbursements where loss_id = l.loss_id and coalesce(reference, '') not like 'Liquidation %') then
      update removal_lines set loss_id = null where id = p_line;
      delete from losses where id = l.loss_id;
    end if;
    return;
  end if;
  if l.loss_id is null then
    select round(landed_per_unit_gbp, 4), case when currency = 'INR' then round(landed_per_unit_inr, 4) end into gbp, inr
      from v_purchase_lines where product_id = l.product_id and landed_per_unit_gbp is not null and unit_price is not null
     order by period_month desc, id desc limit 1;
    insert into losses (occurred_on, reason, source, company_code, platform, product_id, qty, unit_cost_gbp, unit_cost_inr, removal_line_id, reference, import_ref, created_by)
    values (coalesce(o.requested_on, london_today()),
            coalesce(l.loss_reason, case o.order_type when 'liquidation' then 'liquidation' when 'disposal' then 'disposed_unsellable' else 'disposed_by_amazon' end),
            'disposal', o.company_code, 'AMAZON', l.product_id, l.disposed_qty, coalesce(gbp, 0), inr, l.id, o.removal_order_id, l.import_ref, auth.uid())
    returning id into lid;
    update removal_lines set loss_id = lid where id = p_line;
  else
    lid := l.loss_id;
    update losses set qty = l.disposed_qty, reason = coalesce(l.loss_reason, reason) where id = lid and (qty <> l.disposed_qty or reason is distinct from coalesce(l.loss_reason, reason));
  end if;
  -- liquidation money: one reimbursement per line, kept in step
  delete from loss_reimbursements where loss_id = lid and reference = 'Liquidation ' || o.removal_order_id and coalesce(l.liquidation_gbp, 0) = 0;
  if coalesce(l.liquidation_gbp, 0) > 0 then
    if exists (select 1 from loss_reimbursements where loss_id = lid and reference = 'Liquidation ' || o.removal_order_id) then
      update loss_reimbursements set amount = l.liquidation_gbp, units = l.disposed_qty where loss_id = lid and reference = 'Liquidation ' || o.removal_order_id and amount <> l.liquidation_gbp;
    else
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference, import_ref)
      values (lid, coalesce(o.requested_on, london_today()), l.liquidation_gbp, 'GBP', l.disposed_qty, 'Liquidation ' || o.removal_order_id, l.import_ref);
    end if;
  end if;
end $$;
create function removal_line_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.loss_id is not null then delete from losses where id = old.loss_id; end if;
    perform refresh_removal_order_flags(old.order_id);
    return null;
  end if;
  if tg_op = 'UPDATE' and new.disposed_qty = old.disposed_qty and new.loss_reason is not distinct from old.loss_reason
     and new.liquidation_gbp is not distinct from old.liquidation_gbp and new.product_id is not distinct from old.product_id then
    perform refresh_removal_order_flags(new.order_id);
    return null;
  end if;
  perform sync_removal_line_loss(new.id);
  perform refresh_removal_order_flags(new.order_id);
  return null;
end $$;
create trigger y_removal_line after insert or update or delete on removal_lines for each row execute function removal_line_after();

-- RET-06 AC4: a return-type order with units still not shipped X days after the request
create function refresh_removal_order_flags(p_order bigint default null, p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare o v_removal_orders; t date := coalesce(p_today, london_today()); days integer := setting_num('removal_in_process_days', 60)::int;
begin
  for o in select * from v_removal_orders where (p_order is null or id = p_order) loop
    perform set_flag('removal_in_process', 'warning', 'removal_orders', o.id, date_trunc('month', coalesce(o.requested_on, o.created_at::date))::date, o.company_code,
      o.order_type = 'return' and o.outstanding > 0 and o.requested_on is not null and t > o.requested_on + days,
      format('Removal still in process: %s, %s unit%s not shipped %s days after the request', o.removal_order_id, o.outstanding,
             case when o.outstanding = 1 then '' else 's' end, t - o.requested_on));
  end loop;
end $$;

-- the flags of one return (RET-05, RET-06 AC4, RET-07): a removal parcel not received is an Amazon case, not a "Chase return";
-- a returnless refund is never chased; the platform claim is named for the platform
create or replace function refresh_return_flags(p_return bigint default null, p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r returns; t date := coalesce(p_today, london_today()); days integer := setting_num('returns_chase_days', 14)::int;
        m date; exp integer; disposed integer; late boolean;
begin
  for r in select * from returns where (p_return is null or id = p_return) loop
    m := date_trunc('month', coalesce(r.tracking_date, r.removal_date, r.created_at::date))::date;
    exp := return_expected(r);
    late := r.received_qty is null and not r.not_received and r.tracking_date is not null and t > r.tracking_date + days;
    perform set_flag('product_not_in_catalogue', 'warning', 'returns', r.id, m, r.company_code, r.product_id is null,
      'Product not in catalogue: ' || coalesce(nullif(btrim(r.product_text), ''), r.fnsku, r.asin, 'no product given'));
    perform set_flag('chase_return', 'warning', 'returns', r.id, m, r.company_code, r.kind = 'customer' and late,
      format('Chase return: %s, in transit since %s', return_title(r), to_char(r.tracking_date, 'FMDD Mon YYYY')));
    perform set_flag('removal_not_received', 'warning', 'returns', r.id, m, r.company_code, r.kind = 'removal' and late,
      format('Removal shipped, not received: %s, shipped %s', return_title(r), to_char(r.tracking_date, 'FMDD Mon YYYY')));
    perform set_flag(case r.kind when 'removal' then 'removal_short' else 'platform_case' end, 'warning', 'returns', r.id, m, r.company_code,
      r.received_qty is not null and r.received_qty < exp and r.short_outcome is null,
      case when r.kind = 'customer' then case r.platform when 'AMAZON_FBM' then 'SAFE-T claim: ' when 'EBAY' then 'eBay case: ' else 'Platform case: ' end else '' end
      || format('%s short, %s', exp - coalesce(r.received_qty, 0), return_title(r)));
    select coalesce(sum(p.qty), 0) into disposed from return_parts p join return_lists a on a.kind = 'action' and a.code = p.action
     where p.return_id = r.id and a.effect = 'loss';
    perform set_flag('check_amazon_reimbursement', 'warning', 'returns', r.id, m, r.company_code,
      r.kind = 'removal' and disposed > 0 and r.reimb_outcome is null,
      format('Check Amazon reimbursement: %s disposed, %s', disposed, return_title(r)));
  end loop;
  if p_return is null then perform refresh_removal_order_flags(null, p_today); end if;
end $$;

-- RET-07: a returnless refund: nothing is coming back (no chase), and it is a loss straight away
create or replace function return_before() returns trigger language plpgsql security definer set search_path = public as $$
declare pid bigint;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  if new.refund_type = 'returnless' and new.received_qty is null then new.not_received := true; end if;
  if new.product_id is not null and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id) then
    if new.matched_by is null or new.matched_by = 'none' then new.matched_by := 'chosen'; end if;
  elsif new.product_id is null then
    pid := null;
    if nullif(btrim(new.fnsku), '') is not null then
      select product_id into pid from listings where upper(fnsku) = upper(btrim(new.fnsku)) order by (company_code = new.company_code) desc, id limit 1;
      if pid is not null then new.matched_by := 'fnsku'; end if;
    end if;
    if pid is null and nullif(btrim(new.asin), '') is not null then
      select product_id into pid from listings where upper(asin) = upper(btrim(new.asin)) order by (company_code = new.company_code) desc, id limit 1;
      if pid is not null then new.matched_by := 'asin'; end if;
    end if;
    if pid is null and nullif(btrim(new.product_text), '') is not null then
      select id into pid from products where lower(btrim(name)) = lower(btrim(new.product_text)) order by active desc, id limit 1;
      if pid is not null then new.matched_by := 'name'; end if;
    end if;
    new.product_id := pid;
    if pid is null then new.matched_by := 'none'; end if;
  end if;
  return new;
end $$;
create or replace function return_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform set_flag(x, 'warning', 'returns', old.id, null, null, false, '')
       from unnest(array['product_not_in_catalogue', 'chase_return', 'removal_not_received', 'removal_short', 'platform_case', 'check_amazon_reimbursement']) x;
    perform refresh_frequent_returns(old.product_id);
    if old.removal_line_id is not null then perform refresh_removal_order_flags((select order_id from removal_lines where id = old.removal_line_id)); end if;
    return null;
  end if;
  if new.kind = 'customer' and new.refund_type = 'returnless' and new.product_id is not null
     and not exists (select 1 from losses where return_id = new.id and reason = 'refunded_no_return') then
    perform make_return_loss(new, null, new.qty, 'refunded_no_return', null, 'Returnless refund', coalesce(new.refund_on, london_today()));
  end if;
  if is_importing() then return null; end if;
  perform refresh_return_flags(new.id);
  perform refresh_frequent_returns(new.product_id);
  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then perform refresh_frequent_returns(old.product_id); end if;
  if new.removal_line_id is not null then perform refresh_removal_order_flags((select order_id from removal_lines where id = new.removal_line_id)); end if;
  return null;
end $$;

-- the new case types, and where they live
insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('removal_in_process', 'Removal still in process', true, 'entered_by', true),
  ('removal_not_received', 'Raise Amazon case (removal not received)', true, 'entered_by', true)
on conflict (rule) do nothing;
update case_rules set label = 'Open platform case (SAFE-T claim / eBay case)' where rule = 'platform_case';
update case_rules set label = 'Raise Amazon case (removal short)' where rule = 'removal_short';
create or replace function entity_staff_ok(p_entity text) returns boolean language sql immutable as $$
  select p_entity in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch', 'returns', 'removal_orders')
$$;
drop policy read_flags on flags;
create policy read_flags on flags for select to authenticated
  using (can_view_money() or (is_staff() and entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch', 'returns', 'removal_orders')));
create or replace function open_case_for_flag(f flags) returns void
language plpgsql security definer set search_path = public as $$
declare r case_rules; who uuid; cid bigint; everyone boolean;
begin
  if flag_on('no_cases') then return; end if;
  select * into r from case_rules where rule = f.rule;
  if not found or not r.creates_case then return; end if;
  if exists (select 1 from cases where flag_id = f.id and status <> 'resolved') then return; end if;
  if f.entity_type not in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'products', 'inventory', 'returns', 'removal_orders') then return; end if;
  everyone := r.assign_to = 'everyone' and r.staff_ok and entity_staff_ok(f.entity_type);
  who := case when everyone then null else case_assignee(r, f.entity_type, f.entity_id) end;
  insert into cases (flag_id, rule, entity_type, entity_id, title, staff_ok, assigned_to, shared, due_on)
  values (f.id, f.rule, f.entity_type, f.entity_id, f.message, r.staff_ok and entity_staff_ok(f.entity_type), who, everyone,
          add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note)
  values (cid, auth.uid(), 'created', who, 'Raised by the "' || r.label || '" flag' || case when everyone then '; for everyone' else '' end);
end $$;

-- RET-06 AC5: an Amazon case is due before Amazon's claim window closes (counted from the ship or receipt date)
create function amazon_claim_due() returns trigger language plpgsql security definer set search_path = public as $$
declare r returns; d date;
begin
  if new.entity_type = 'returns' and new.rule in ('removal_short', 'removal_not_received', 'check_amazon_reimbursement') then
    select * into r from returns where id = new.entity_id;
    d := coalesce(r.received_on, r.tracking_date);
    if d is not null then
      new.due_on := least(new.due_on, greatest(london_today(), d + setting_num('amazon_claim_days', 60)::int - 7));
    end if;
  end if;
  return new;
end $$;
create trigger a_amazon_claim_due before insert on cases for each row execute function amazon_claim_due();

-- the case list links a removal order case to its order
create or replace view v_cases with (security_invoker = true) as
select c.*, r.label as rule_label, case when c.shared then 'Everyone' else person_name(c.assigned_to) end as assigned_name,
       (c.status <> 'resolved' and c.due_on < london_today()) as overdue,
       case c.entity_type
         when 'purchase_lines' then '/purchases/' || c.entity_id
         when 'shipments' then '/shipments/' || c.entity_id
         when 'shipment_items' then '/shipments/' || (select i.shipment_id from shipment_items i where i.id = c.entity_id)
         when 'payments' then '/reconciliation'
         when 'products' then '/inventory/' || c.entity_id
         when 'inventory' then '/inventory'
         when 'returns' then '/returns/' || c.entity_id
         when 'removal_orders' then '/returns/removals/' || c.entity_id
         else '/flags' end as link,
       g.key as group_key, g.label as group_label
  from cases c left join case_rules r on r.rule = c.rule
  left join lateral case_group(c.entity_type, c.entity_id) g on true;
create or replace view v_my_cases with (security_invoker = true) as
select * from v_cases where status <> 'resolved' and (assigned_to = auth.uid() or (shared and is_staff()));
grant select on v_cases, v_my_cases to authenticated;

-- RET-05 AC3 closes "removal not received" the same way as the other returns cases
create or replace function resolve_return_case(p_case bigint, p_outcome text, p_gbp numeric, p_ref text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c cases := case_for_actor(p_case); r returns; missing integer; lid bigint; label text; note text := nullif(btrim(coalesce(p_note, '')), '');
        ref text := nullif(btrim(coalesce(p_ref, '')), '');
begin
  if c.entity_type <> 'returns' then raise exception 'This is not a returns case.' using errcode = 'P0001'; end if;
  if c.status = 'resolved' then raise exception 'This case is already resolved.' using errcode = 'P0001'; end if;
  select * into r from returns where id = c.entity_id for update;
  if p_outcome = 'reimbursed' and coalesce(p_gbp, 0) <= 0 then raise exception 'Enter the £ amount reimbursed.' using errcode = 'P0001'; end if;
  if c.rule = 'check_amazon_reimbursement' then
    if p_outcome not in ('reimbursed', 'not_reimbursed') then raise exception 'Choose Reimbursed or Not reimbursed.' using errcode = 'P0001'; end if;
  elsif c.rule in ('chase_return', 'removal_not_received', 'removal_short', 'platform_case') then
    if p_outcome not in ('not_recovered', 'reimbursed') then raise exception 'Choose Not recovered or Reimbursed.' using errcode = 'P0001'; end if;
  else
    raise exception 'This case closes with a note.' using errcode = 'P0001';
  end if;
  label := case p_outcome when 'not_recovered' then 'Not recovered' when 'reimbursed' then 'Reimbursed' else 'Not reimbursed' end;
  update cases set status = 'resolved', resolution = 'outcome', outcome = p_outcome, outcome_gbp = p_gbp, external_ref = coalesce(ref, external_ref),
                   resolution_note = note, resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
   where id = c.id;
  insert into case_events (case_id, by, kind, note) values (c.id, auth.uid(), 'outcome',
    label || coalesce(' £' || to_char(p_gbp, 'FM999,990.00'), '') || coalesce(' (' || ref || ')', '') || coalesce(': ' || note, ''));
  if c.rule = 'check_amazon_reimbursement' then
    if p_outcome = 'reimbursed' then
      select id into lid from losses where return_id = r.id order by id limit 1;
      if lid is null then raise exception 'There is no disposal loss on this removal to reimburse.' using errcode = 'P0001'; end if;
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, reference, case_id) values (lid, london_today(), p_gbp, 'GBP', ref, c.id);
    end if;
    update returns set reimb_outcome = p_outcome where id = r.id;
  else
    missing := case when c.rule in ('chase_return', 'removal_not_received') then return_expected(r) else return_expected(r) - coalesce(r.received_qty, 0) end;
    lid := make_return_loss(r, null, missing, case when c.rule in ('removal_short', 'removal_not_received') then 'shipment_shortage' else 'lost_in_post' end, c.id, note, london_today());
    if p_outcome = 'reimbursed' and lid is not null then
      insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference, case_id) values (lid, london_today(), p_gbp, 'GBP', missing, ref, c.id);
    end if;
    if c.rule in ('chase_return', 'removal_not_received') then update returns set not_received = true where id = r.id;
    else update returns set short_outcome = p_outcome where id = r.id; end if;
  end if;
end $$;

-- ---------------------------------------------------------------- removals already entered become one-product orders
insert into removal_orders (company_code, removal_order_id, order_type, requested_on, created_by, created_at, import_ref)
select distinct on (company_code, coalesce(removal_order_id, '#' || id)) company_code, coalesce(removal_order_id, '#' || id), 'return', removal_date, created_by, created_at, import_ref
  from returns where kind = 'removal' and removal_line_id is null
 order by company_code, coalesce(removal_order_id, '#' || id), id
on conflict (company_code, removal_order_id) do nothing;
alter table removal_lines disable trigger user;
insert into removal_lines (order_id, product_id, product_text, fnsku, asin, requested_qty, import_ref)
select o.id, r.product_id, min(r.product_text), min(r.fnsku), min(r.asin), sum(greatest(r.qty, coalesce(r.dispatched_qty, 0))), min(r.import_ref)
  from returns r join removal_orders o on o.company_code = r.company_code and o.removal_order_id = coalesce(r.removal_order_id, '#' || r.id)
 where r.kind = 'removal' and r.removal_line_id is null
 group by o.id, r.product_id, coalesce(r.fnsku, r.asin, r.product_text);
alter table removal_lines enable trigger user;
alter table returns disable trigger user;
update returns r set removal_line_id = l.id
  from removal_lines l join removal_orders o on o.id = l.order_id
 where r.kind = 'removal' and r.removal_line_id is null and o.company_code = r.company_code and o.removal_order_id = coalesce(r.removal_order_id, '#' || r.id)
   and r.product_id is not distinct from l.product_id and coalesce(r.fnsku, r.asin, r.product_text) is not distinct from coalesce(l.fnsku, l.asin, l.product_text);
alter table returns enable trigger user;

grant execute on function add_removal_shipment(bigint, text, text, date, jsonb), refresh_removal_order_flags(bigint, date), sync_removal_line_loss(bigint) to authenticated;
