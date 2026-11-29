-- INV-01..INV-06 (29 Nov 2026): home stock at 2 Copperfield Crescent, per product, from the existing product list.
-- Stock changes only two ways: a received Home (UK) box adds its good units (received − defective), and a count replaces
-- the figure. Everything is kept as a history of events (who, when). Deliveries received before this went live are not
-- added: stock starts from the first count. Reorder levels/quantities (per product) and the count day are admin settings.
-- A product at or below its level raises a "Reorder needed" flag whose case goes to every admin and India team member.

insert into settings (key, value, description) values
  ('inventory_count_day', '0', 'Inventory: weekly count day (0 = Sunday, 1 = Monday … 6 = Saturday)')
on conflict (key) do nothing;

create table inventory_items (
  product_id     bigint primary key references products (id) on delete cascade,
  reorder_level  integer check (reorder_level >= 0),
  reorder_qty    integer check (reorder_qty > 0),
  on_order_ref   text,
  on_order_date  date,
  on_order_by    uuid references profiles (id),
  on_order_at    timestamptz,
  updated_at     timestamptz not null default now()
);

create table count_sessions (
  id          bigint generated always as identity primary key,
  counted_on  date not null,
  counted_by  uuid not null references profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);

create table stock_events (
  id                bigint generated always as identity primary key,
  product_id        bigint not null references products (id) on delete cascade,
  kind              text not null check (kind in ('count', 'delivery', 'delivery_correction')),
  qty               integer not null,                -- count: the figure counted; delivery: units added (+/−)
  expected_before   integer,                         -- count: what the app expected just before it
  session_id        bigint references count_sessions (id) on delete cascade,
  shipment_id       bigint references shipments (id) on delete set null,
  shipment_item_id  bigint,
  event_date        date not null,
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  constraint stock_count_not_negative check (kind <> 'count' or qty >= 0)
);
create index stock_events_product_idx on stock_events (product_id, id);

create table stock_event_edits (
  id        bigint generated always as identity primary key,
  event_id  bigint not null references stock_events (id) on delete cascade,
  old_qty   integer not null,
  new_qty   integer not null,
  by        uuid default auth.uid(),
  at        timestamptz not null default now()
);

-- units of each box line already added to home stock (so a correction adds or takes away only the difference)
create table stock_credits (
  shipment_item_id  bigint primary key references shipment_items (id) on delete cascade,
  credited          integer not null
);
-- decision 3: home boxes already received are not added; they are marked as already counted for
insert into stock_credits (shipment_item_id, credited)
select i.id, greatest(i.qty - i.short_qty - i.defective_qty, 0)
  from shipment_items i join shipments s on s.id = i.shipment_id
 where s.destination = 'home' and s.status in ('received', 'received_partial');

-- reading: everyone signed in; writing only through the functions below
alter table inventory_items enable row level security;
alter table count_sessions enable row level security;
alter table stock_events enable row level security;
alter table stock_event_edits enable row level security;
alter table stock_credits enable row level security;
create policy read_all on inventory_items for select to authenticated using (is_active_user());
create policy read_all on count_sessions for select to authenticated using (is_active_user());
create policy read_all on stock_events for select to authenticated using (is_active_user());
create policy read_all on stock_event_edits for select to authenticated using (is_active_user());
revoke insert, update, delete, truncate on inventory_items, count_sessions, stock_events, stock_event_edits, stock_credits from authenticated, anon;
grant select on inventory_items, count_sessions, stock_events, stock_event_edits to authenticated;
create trigger z_audit after insert or update or delete on inventory_items for each row execute function write_audit();
create trigger z_audit after insert or update or delete on stock_events for each row execute function write_audit();
create trigger z_audit after insert or update or delete on count_sessions for each row execute function write_audit();

-- INV-01: every stock product, with its stock (last count + deliveries recorded since), status and last purchase
create view v_inventory with (security_invoker = true) as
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
         lb.vendor_name as last_supplier, lb.unit_price as last_price, lb.currency as last_price_currency
    from products p
    left join last_count lc on lc.product_id = p.id
    left join count_sessions cs on cs.id = lc.session_id
    left join since s on s.product_id = p.id
    left join inventory_items ii on ii.product_id = p.id
    left join last_buy lb on lb.product_id = p.id
   where p.active and p.category = 'stock'
)
select b.*, person_name(b.counted_by) as counted_by_name, person_name(b.on_order_by) as on_order_by_name,
       case when b.counted is null then 'not_counted'
            when b.reorder_level is not null and b.stock <= b.reorder_level then case when b.on_order_ref is not null then 'on_order' else 'reorder' end
            else 'ok' end as status
  from base b;
create view v_reorder_list with (security_invoker = true) as
select * from v_inventory where status in ('reorder', 'on_order');

-- the full history: counts, deliveries, delivery corrections and count corrections, with who and when
create view v_stock_history with (security_invoker = true) as
select e.id, e.product_id, e.kind, e.qty as change, null::integer as old_qty, e.expected_before, e.event_date, e.created_at as at,
       person_name(e.created_by) as by_name, e.shipment_id,
       case when e.shipment_id is null then null else coalesce('box ' || s.box_no, s.amazon_shipment_id, 'box #' || s.id) end as box_label
  from stock_events e left join shipments s on s.id = e.shipment_id
union all
select x.id + 1000000000, e.product_id, 'count_corrected', x.new_qty, x.old_qty, null, e.event_date, x.at, person_name(x.by), null, null
  from stock_event_edits x join stock_events e on e.id = x.event_id;
grant select on v_inventory, v_reorder_list, v_stock_history to authenticated;

-- current stock of one product (null = never counted or received)
create function stock_of(p_product bigint) returns integer language sql stable security definer set search_path = public as $$
  select stock from v_inventory where product_id = p_product
$$;

-- INV-03 / INV-05: the "Reorder needed" flag (its case goes to everyone); back above the level clears it and "On order"
create function refresh_reorder_flag(p_product bigint) returns void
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
    format('Reorder needed: %s, stock %s%s', r.name, r.stock, coalesce(', order ' || r.reorder_qty, '')));
  if not low and r.on_order_ref is not null then
    update inventory_items set on_order_ref = null, on_order_date = null, on_order_by = null, on_order_at = null, updated_at = now()
     where product_id = p_product;
  end if;
end $$;

-- INV-02: save a count (only the products entered); "counted by" is whoever is signed in
create function save_stock_count(p_date date, p_lines jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare sid bigint; x jsonb; q text; pid bigint; n integer := 0;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can record a count.' using errcode = 'P0001'; end if;
  if p_date is null then raise exception 'Enter the date of the count.' using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    q := btrim(coalesce(x ->> 'qty', ''));
    if q = '' then continue; end if;
    if q !~ '^[0-9]+$' then raise exception 'Enter a number of units, 0 or more' using errcode = 'P0001'; end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Enter at least one count.' using errcode = 'P0001'; end if;
  insert into count_sessions (counted_on, counted_by) values (p_date, auth.uid()) returning id into sid;
  for x in select * from jsonb_array_elements(p_lines) loop
    q := btrim(coalesce(x ->> 'qty', ''));
    if q = '' then continue; end if;
    pid := (x ->> 'product_id')::bigint;
    insert into stock_events (product_id, kind, qty, expected_before, session_id, event_date)
    values (pid, 'count', q::integer, stock_of(pid), sid, p_date);
    perform refresh_reorder_flag(pid);
  end loop;
  perform refresh_count_overdue();
  return sid;
end $$;

-- INV-02 AC4: correct a saved count; old and new, who and when, are kept
create function correct_count(p_event bigint, p_qty integer) returns void
language plpgsql security definer set search_path = public as $$
declare e stock_events;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can correct a count.' using errcode = 'P0001'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter a number of units, 0 or more' using errcode = 'P0001'; end if;
  select * into e from stock_events where id = p_event and kind = 'count';
  if not found then raise exception 'Count not found.' using errcode = 'P0001'; end if;
  if e.qty = p_qty then return; end if;
  update stock_events set qty = p_qty where id = p_event;
  insert into stock_event_edits (event_id, old_qty, new_qty) values (p_event, e.qty, p_qty);
  perform refresh_reorder_flag(e.product_id);
end $$;

-- INV-03: reorder level and quantity for one product (admin)
create function set_reorder(p_product bigint, p_level integer, p_qty integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only an admin can set reorder levels.' using errcode = 'P0001'; end if;
  if p_level < 0 or p_qty <= 0 then raise exception 'Reorder level must be 0 or more, and the reorder quantity more than 0.' using errcode = 'P0001'; end if;
  insert into inventory_items (product_id, reorder_level, reorder_qty) values (p_product, p_level, p_qty)
  on conflict (product_id) do update set reorder_level = excluded.reorder_level, reorder_qty = excluded.reorder_qty, updated_at = now();
  perform refresh_reorder_flag(p_product);
end $$;

-- INV-05 AC3: one person marks it Ordered: On order (who, when, supplier reference); the shared case closes for everyone
create function mark_ordered(p_product bigint, p_ref text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare ref text := nullif(btrim(coalesce(p_ref, '')), ''); note text;
begin
  if not is_staff() then raise exception 'Only an admin or the India team can mark an order.' using errcode = 'P0001'; end if;
  if ref is null then raise exception 'Enter the supplier reference.' using errcode = 'P0001'; end if;
  if p_date is null then raise exception 'Enter the date it was ordered.' using errcode = 'P0001'; end if;
  insert into inventory_items (product_id, on_order_ref, on_order_date, on_order_by, on_order_at) values (p_product, ref, p_date, auth.uid(), now())
  on conflict (product_id) do update set on_order_ref = ref, on_order_date = p_date, on_order_by = auth.uid(), on_order_at = now(), updated_at = now();
  note := format('Ordered: %s on %s', ref, to_char(p_date, 'FMDD Mon YYYY'));
  with done as (
    update cases set status = 'resolved', resolution = 'owner', resolution_note = note, resolved_by = auth.uid(), resolved_at = now(), updated_at = now()
     where rule = 'reorder_needed' and entity_type = 'products' and entity_id = p_product and status <> 'resolved' returning id)
  insert into case_events (case_id, by, kind, note) select id, auth.uid(), 'resolved', note from done;
end $$;

-- INV-06: a received Home (UK) box adds its good units; corrections add or take away the difference; FBA boxes never count
create function sync_item_stock(p_item bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i record; target integer; had integer; delta integer;
begin
  select si.id, si.qty, si.short_qty, si.defective_qty, si.shipment_id, pl.product_id, s.destination, s.status, s.received_on
    into i from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id join shipments s on s.id = si.shipment_id
   where si.id = p_item;
  if not found then return; end if;
  target := case when i.destination = 'home' and i.status in ('received', 'received_partial')
                 then greatest(i.qty - i.short_qty - i.defective_qty, 0) else 0 end;
  select credited into had from stock_credits where shipment_item_id = p_item;
  delta := target - coalesce(had, 0);
  if delta = 0 then return; end if;
  insert into stock_events (product_id, kind, qty, shipment_id, shipment_item_id, event_date)
  values (i.product_id, case when coalesce(had, 0) = 0 and delta > 0 then 'delivery' else 'delivery_correction' end, delta,
          i.shipment_id, p_item, coalesce(i.received_on, london_today()));
  insert into stock_credits (shipment_item_id, credited) values (p_item, target)
  on conflict (shipment_item_id) do update set credited = excluded.credited;
  perform refresh_reorder_flag(i.product_id);
end $$;

create function stock_on_item_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_importing() then return null; end if;
  if tg_op = 'INSERT' or (new.qty, new.short_qty, new.defective_qty) is distinct from (old.qty, old.short_qty, old.defective_qty) then
    perform sync_item_stock(new.id);
  end if;
  return null;
end $$;
create trigger y_item_stock after insert or update on shipment_items for each row execute function stock_on_item_change();

create function stock_on_box_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if is_importing() then return null; end if;
  if (new.status, new.destination) is distinct from (old.status, old.destination) then
    for r in select id from shipment_items where shipment_id = new.id loop perform sync_item_stock(r.id); end loop;
  end if;
  return null;
end $$;
create trigger y_box_stock after update on shipments for each row execute function stock_on_box_change();

-- INV-04: the weekly count is due on the count day; a count in the 7 days up to it (or any later) covers it.
-- The day after a missed count day, "Stock count overdue: due Sunday 29 Nov 2026" is raised; a count clears it.
create function refresh_count_overdue(p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, london_today()); d integer := setting_num('inventory_count_day', 0)::integer;
        due date; covered boolean; k bigint; r record;
begin
  due := t - ((extract(dow from t)::integer - d + 7) % 7);
  covered := exists (select 1 from count_sessions where counted_on >= due - 6);
  k := to_char(due, 'YYYYMMDD')::bigint;
  for r in select entity_id from flags where rule = 'stock_count_overdue' and status <> 'resolved' and entity_id <> k loop
    perform set_flag('stock_count_overdue', 'warning', 'inventory', r.entity_id, null, null, false, '');
  end loop;
  perform set_flag('stock_count_overdue', 'warning', 'inventory', k, null, null, t > due and not covered,
    format('Stock count overdue: due %s', to_char(due, 'FMDay FMDD Mon YYYY')));
end $$;
grant execute on function refresh_count_overdue(date) to authenticated;

-- the nightly check covers inventory too (otherwise unchanged)
create or replace function refresh_all_flags() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select id from purchase_lines loop perform refresh_line_flags(r.id); n := n + 1; end loop;
  for r in select id from shipments      loop perform refresh_shipment_flags(r.id); end loop;
  for r in select id from payments       loop perform refresh_payment_flags(r.id); end loop;
  for r in select id from shipment_items where short_qty > 0 or defective_qty > 0 or outcome is not null loop perform refresh_item_flags(r.id); end loop;
  for r in select product_id from inventory_items loop perform refresh_reorder_flag(r.product_id); end loop;
  perform refresh_count_overdue();
  return n;
end $$;

-- the India team sees inventory flags too
drop policy read_flags on flags;
create policy read_flags on flags for select to authenticated
  using (can_view_money() or (is_staff() and entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory')));

-- ---------------------------------------------------------------- shared cases (FLG-03, "Everyone")
alter table cases add column shared boolean not null default false;
alter table cases alter column assigned_to drop not null;
alter table case_rules drop constraint case_rules_assign_to_check;
alter table case_rules add constraint case_rules_assign_to_check check (assign_to in ('entered_by', 'person', 'everyone'));
insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('reorder_needed', 'Reorder needed', true, 'everyone', true),
  ('stock_count_overdue', 'Stock count overdue', false, 'everyone', true);

create or replace function case_rule_checks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.assign_to = 'everyone' then
    if not new.staff_ok then raise exception 'Cases about payments and money can only go to an admin.' using errcode = 'P0001'; end if;
    new.assignee := null;
  elsif new.assignee is not null and not can_take_case(new.assignee, new.staff_ok) then
    raise exception '%', case when new.staff_ok then 'Choose an active admin or India team member.'
                              else 'Cases about payments and money can only go to an admin.' end using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function entity_staff_ok(p_entity text) returns boolean language sql immutable as $$
  select p_entity in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory')
$$;

create or replace function open_case_for_flag(f flags) returns void
language plpgsql security definer set search_path = public as $$
declare r case_rules; who uuid; cid bigint; everyone boolean;
begin
  if flag_on('no_cases') then return; end if;
  select * into r from case_rules where rule = f.rule;
  if not found or not r.creates_case then return; end if;
  if exists (select 1 from cases where flag_id = f.id and status <> 'resolved') then return; end if;
  if f.entity_type not in ('purchase_lines', 'shipments', 'shipment_items', 'payments', 'products', 'inventory') then return; end if;
  everyone := r.assign_to = 'everyone' and r.staff_ok and entity_staff_ok(f.entity_type);
  who := case when everyone then null else case_assignee(r, f.entity_type, f.entity_id) end;
  insert into cases (flag_id, rule, entity_type, entity_id, title, staff_ok, assigned_to, shared, due_on)
  values (f.id, f.rule, f.entity_type, f.entity_id, f.message, r.staff_ok and entity_staff_ok(f.entity_type), who, everyone,
          add_working_days(london_today(), setting_num('case_due_working_days', 3)::int))
  returning id into cid;
  insert into case_events (case_id, by, kind, to_user, note)
  values (cid, auth.uid(), 'created', who, 'Raised by the "' || r.label || '" flag' || case when everyone then '; for everyone' else '' end);
end $$;

create or replace function case_for_actor(p_case bigint) returns cases
language plpgsql stable security definer set search_path = public as $$
declare c cases;
begin
  select * into c from cases where id = p_case;
  if not found then raise exception 'Case not found.' using errcode = 'P0001'; end if;
  if not (is_admin() or (is_staff() and c.staff_ok and (c.assigned_to = auth.uid() or c.shared))) then
    raise exception 'This case is not assigned to you.' using errcode = 'P0001';
  end if;
  return c;
end $$;

-- reassigning a shared case gives it to one person
create or replace function reassign_case(p_case bigint, p_to uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c cases;
begin
  if not is_admin() then raise exception 'Only an admin can reassign a case.' using errcode = 'P0001'; end if;
  select * into c from cases where id = p_case;
  if not found then raise exception 'Case not found.' using errcode = 'P0001'; end if;
  if not can_take_case(p_to, c.staff_ok) then
    raise exception '%', case when c.staff_ok then 'Choose an active admin or India team member.'
                              else 'This case is about payments or money, so it can only go to an admin.' end using errcode = 'P0001';
  end if;
  update cases set assigned_to = p_to, shared = false, updated_at = now() where id = p_case;
  insert into case_events (case_id, by, kind, from_user, to_user, note) values (p_case, auth.uid(), 'reassigned', c.assigned_to, p_to, nullif(btrim(coalesce(p_note, '')), ''));
end $$;

drop policy read_cases on cases;
create policy read_cases on cases for select to authenticated
  using (can_view_money() or (is_staff() and staff_ok and (assigned_to = auth.uid() or shared)));

drop view v_my_cases;
drop view v_cases;
create view v_cases with (security_invoker = true) as
select c.*, r.label as rule_label, case when c.shared then 'Everyone' else person_name(c.assigned_to) end as assigned_name,
       (c.status <> 'resolved' and c.due_on < london_today()) as overdue,
       case c.entity_type
         when 'purchase_lines' then '/purchases/' || c.entity_id
         when 'shipments' then '/shipments/' || c.entity_id
         when 'shipment_items' then '/shipments/' || (select i.shipment_id from shipment_items i where i.id = c.entity_id)
         when 'payments' then '/reconciliation'
         when 'products' then '/inventory/' || c.entity_id
         when 'inventory' then '/inventory'
         else '/flags' end as link
  from cases c left join case_rules r on r.rule = c.rule;
create view v_my_cases with (security_invoker = true) as
select * from v_cases where status <> 'resolved' and (assigned_to = auth.uid() or (shared and is_staff()));
grant select on v_cases, v_my_cases to authenticated;
