-- Update for the live project (30 Nov 2026): INV-07 save a count row by row (one visit to the count sheet = one count),
-- FLG-04 related cases (same shipment or invoice) shown together and resolved in one go.
-- Run AFTER 2026-11-29_sales_tab.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "function save_stock_count(date, jsonb) does not exist", it has already been applied: nothing to do.
-- No data changes.

-- INV-07: a count can be saved product by product. One visit to the count sheet is one count: the first row saved starts it,
-- and rows saved after that from the same sheet (or Save all) pass its number, so they join it as long as it is still the
-- latest count. Saving a product again in that count replaces its figure and the old one is kept, unless something (e.g. a
-- delivery) has changed its stock in between: then it is a fresh figure, so the order of events stays right.
-- Opening the sheet again later starts a new count, as before.
drop function save_stock_count(date, jsonb);
create function save_stock_count(p_date date, p_lines jsonb, p_session bigint default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare sid bigint; x jsonb; q text; pid bigint; n integer := 0; ev stock_events;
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
  if p_session is not null then
    select id into sid from count_sessions
     where id = p_session and counted_on = p_date and counted_by = auth.uid() and id = (select max(id) from count_sessions);
  end if;
  if sid is null then
    insert into count_sessions (counted_on, counted_by) values (p_date, auth.uid()) returning id into sid;
  end if;
  for x in select * from jsonb_array_elements(p_lines) loop
    q := btrim(coalesce(x ->> 'qty', ''));
    if q = '' then continue; end if;
    pid := (x ->> 'product_id')::bigint;
    select * into ev from stock_events where session_id = sid and product_id = pid and kind = 'count' order by id desc limit 1;
    if found and not exists (select 1 from stock_events where product_id = pid and id > ev.id) then
      if ev.qty <> q::integer then
        update stock_events set qty = q::integer where id = ev.id;
        insert into stock_event_edits (event_id, old_qty, new_qty) values (ev.id, ev.qty, q::integer);
      end if;
    else
      insert into stock_events (product_id, kind, qty, expected_before, session_id, event_date)
      values (pid, 'count', q::integer, stock_of(pid), sid, p_date);
    end if;
    perform refresh_reorder_flag(pid);
  end loop;
  perform refresh_count_overdue();
  return sid;
end $$;
grant execute on function save_stock_count(date, jsonb, bigint) to authenticated;

-- FLG-04: related cases. Cases about one shipment (its box lines, or the box) share a group; purchase-line cases share
-- the invoice's group (company, supplier and invoice number), or the shipment the line is in when it has no invoice number.
create function case_group(p_entity text, p_id bigint) returns table (key text, label text)
language plpgsql stable security definer set search_path = public as $$
declare sid bigint; l record;
begin
  if p_entity = 'shipment_items' then select shipment_id into sid from shipment_items where id = p_id;
  elsif p_entity = 'shipments' then sid := p_id;
  elsif p_entity = 'purchase_lines' then
    select pl.id, pl.company_code, pl.vendor_id, pl.invoice_no, v.name as vendor_name,
           coalesce(pl.shipment_id, (select min(i.shipment_id) from shipment_items i where i.purchase_line_id = pl.id)) as ship
      into l from purchase_lines pl left join vendors v on v.id = pl.vendor_id where pl.id = p_id;
    if l.id is null then return query select 'L' || p_id, 'Purchase line'; return; end if;
    if nullif(btrim(coalesce(l.invoice_no, '')), '') is not null then
      return query select 'I' || coalesce(l.company_code, '') || '|' || coalesce(l.vendor_id::text, '') || '|' || lower(btrim(l.invoice_no)),
                          'Invoice ' || btrim(l.invoice_no) || coalesce(' (' || l.vendor_name || ')', '');
      return;
    end if;
    sid := l.ship;
    if sid is null then return query select 'L' || p_id, 'Purchase line'; return; end if;
  else
    return query select upper(left(p_entity, 1)) || p_id, null::text; return;
  end if;
  return query select 'S' || sid, coalesce(s.amazon_shipment_id, 'Box ' || s.box_no, s.tracking_no, 'Shipment #' || s.id) from shipments s where s.id = sid;
  if not found then return query select 'S' || sid, 'Shipment #' || sid; end if;
end $$;

-- the case list and screen read the group with each case (new columns at the end)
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
         else '/flags' end as link,
       g.key as group_key, g.label as group_label
  from cases c left join case_rules r on r.rule = c.rule
  left join lateral case_group(c.entity_type, c.entity_id) g on true;
create or replace view v_my_cases with (security_invoker = true) as
select * from v_cases where status <> 'resolved' and (assigned_to = auth.uid() or (shared and is_staff()));
grant select on v_cases, v_my_cases to authenticated;

-- FLG-04 AC2: one reference (e.g. one Amazon case ID) on several cases at once. Each case is checked; all or nothing.
create function set_case_reference_many(p_cases bigint[], p_ref text) returns integer
language plpgsql security definer set search_path = public as $$
declare id bigint; n integer := 0;
begin
  if coalesce(array_length(p_cases, 1), 0) = 0 then raise exception 'Tick at least one case.' using errcode = 'P0001'; end if;
  foreach id in array p_cases loop
    perform set_case_reference(id, p_ref);
    n := n + 1;
  end loop;
  return n;
end $$;

-- FLG-04 AC3: resolve several cases at once. Each item: {case, outcome, gbp, note}. Shortage cases need an outcome;
-- others need a note. Each case is checked and gets its own history entry; one bad item and nothing is saved.
create function resolve_cases(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare x jsonb; c cases; n integer := 0;
begin
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Tick at least one case.' using errcode = 'P0001'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    c := case_for_actor((x ->> 'case')::bigint);
    if c.entity_type = 'shipment_items' and coalesce(x ->> 'outcome', '') <> '' then
      perform resolve_shortage(c.id, x ->> 'outcome', nullif(x ->> 'gbp', '')::numeric, x ->> 'note');
    else
      perform resolve_case(c.id, x ->> 'note');
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function set_case_reference_many(bigint[], text), resolve_cases(jsonb) to authenticated;
