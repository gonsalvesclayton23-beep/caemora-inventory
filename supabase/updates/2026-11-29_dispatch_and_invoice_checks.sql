-- Update for the live project (29 Nov 2026): DSP-01..DSP-03 daily MFN dispatch figure (new Dispatch login, dashboard line chart,
-- "Daily dispatch not entered" flag) and INV-F1 invoice checks in Purchases ("No invoice attached", "Not in a shipment after 14 days").
-- Only purchase lines entered after this update are checked; nothing already in the app is flagged.
-- Run AFTER 2026-11-29_inventory.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "relation daily_dispatch already exists", it has already been applied: nothing to do.

-- DSP-01..DSP-03 and INV-F1 (29 Nov 2026).
-- Daily MFN dispatch: one total of merchant-fulfilled orders per day (all accounts and platforms), entered after the day's
-- labels are taken, by admins, the India team or a new Dispatch login (which can do nothing else). A missed dispatch day is
-- flagged the next day. Purchases entered from now on are flagged "No invoice attached" until their invoice file is uploaded
-- (a case for whoever entered them), and "Not in a shipment after 14 days" (a setting) until they are boxed.

-- a Dispatch login (compared as text below, so this works in one transaction)
alter type user_role add value if not exists 'dispatch';
create function can_dispatch() returns boolean language sql stable as $$
  select coalesce(app_role()::text in ('admin', 'data_entry', 'dispatch'), false)
$$;

insert into settings (key, value, description) values
  ('dispatch_days', '"1,2,3,4,5,6"', 'Dispatch: days orders are dispatched (0 = Sunday … 6 = Saturday)'),
  ('dispatch_tracking_from', to_jsonb(((now() at time zone 'Europe/London')::date)::text), 'Dispatch: missed days are flagged from this date'),
  ('purchase_checks_from', to_jsonb(now()), 'Purchases entered from this moment are checked for an invoice file and a shipment'),
  ('not_in_shipment_days', '14', 'Flag a purchase not in a shipment this many days after its invoice date')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- DSP-01: the daily figure
create table daily_dispatch (
  id          bigint generated always as identity primary key,
  day         date not null unique,
  orders      integer not null check (orders >= 0),
  note        text,
  entered_by  uuid references profiles (id) default auth.uid(),
  entered_at  timestamptz not null default now(),
  updated_by  uuid references profiles (id),
  updated_at  timestamptz
);
create function daily_dispatch_touch() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.updated_by := auth.uid(); new.updated_at := now(); new.entered_by := old.entered_by; new.entered_at := old.entered_at; end if;
  return new;
end $$;
create trigger b_daily_dispatch before insert or update on daily_dispatch for each row execute function daily_dispatch_touch();
alter table daily_dispatch enable row level security;
create policy read_all on daily_dispatch for select to authenticated using (is_active_user());
create policy dispatch_insert on daily_dispatch for insert to authenticated with check (can_dispatch());
create policy dispatch_update on daily_dispatch for update to authenticated using (can_dispatch()) with check (can_dispatch());
create policy admin_delete on daily_dispatch for delete to authenticated using (is_admin());
grant select, insert, update, delete on daily_dispatch to authenticated;
create trigger z_audit after insert or update or delete on daily_dispatch for each row execute function write_audit();

create view v_daily_dispatch with (security_invoker = true) as
select d.*, person_name(d.entered_by) as entered_by_name, person_name(d.updated_by) as updated_by_name from daily_dispatch d;
grant select on v_daily_dispatch to authenticated;

-- ---------------------------------------------------------------- DSP-03: a missed dispatch day
create function refresh_dispatch_flags(p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, london_today());
        days int[] := string_to_array(coalesce((select value #>> '{}' from settings where key = 'dispatch_days'), '1,2,3,4,5,6'), ',')::int[];
        f date := coalesce((select (value #>> '{}')::date from settings where key = 'dispatch_tracking_from'), t);
        d date; missing bigint[] := '{}'; r record;
begin
  d := greatest(f, t - 31);
  while d < t loop
    if extract(dow from d)::int = any (days) and not exists (select 1 from daily_dispatch where day = d) then
      missing := missing || to_char(d, 'YYYYMMDD')::bigint;
      perform set_flag('dispatch_not_entered', 'warning', 'dispatch', to_char(d, 'YYYYMMDD')::bigint, null, null, true,
                       format('Daily dispatch not entered: %s', to_char(d, 'FMDay FMDD Mon YYYY')));
    end if;
    d := d + 1;
  end loop;
  for r in select entity_id from flags where rule = 'dispatch_not_entered' and status <> 'resolved' and not (entity_id = any (missing)) loop
    perform set_flag('dispatch_not_entered', 'warning', 'dispatch', r.entity_id, null, null, false, '');
  end loop;
end $$;
grant execute on function refresh_dispatch_flags(date) to authenticated;

create function dispatch_entered() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'DELETE' then
    perform set_flag('dispatch_not_entered', 'warning', 'dispatch', to_char(new.day, 'YYYYMMDD')::bigint, null, null, false, '');
  end if;
  return null;
end $$;
create trigger y_dispatch_entered after insert or update on daily_dispatch for each row execute function dispatch_entered();

-- ---------------------------------------------------------------- INV-F1: no invoice attached (purchases entered from now on)
create function purchase_checks_from() returns timestamptz language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::timestamptz from settings where key = 'purchase_checks_from'), now())
$$;

create function refresh_invoice_file_flag(p_line bigint) returns void
language plpgsql security definer set search_path = public as $$
declare l record; has_file boolean;
begin
  select pl.id, pl.category, pl.created_at, pl.company_code, pl.vendor_id, pl.invoice_no, pl.period_month, v.name as vendor_name
    into l from purchase_lines pl join vendors v on v.id = pl.vendor_id where pl.id = p_line;
  if not found then
    update flags set status = 'resolved', resolved_at = now(), resolution_note = 'Line deleted' where rule = 'missing_invoice_file' and entity_type = 'purchase_lines' and entity_id = p_line and status <> 'resolved';
    return;
  end if;
  has_file := l.invoice_no is not null and exists (
    select 1 from invoice_files f where f.company_code = l.company_code and f.vendor_id = l.vendor_id
       and lower(btrim(f.invoice_no)) = lower(btrim(l.invoice_no)));
  perform set_flag('missing_invoice_file', 'warning', 'purchase_lines', l.id, l.period_month, l.company_code,
    l.category = 'stock' and l.created_at >= purchase_checks_from() and not has_file,
    format('No invoice attached: %s (%s)', coalesce(l.invoice_no, 'no invoice number'), l.vendor_name));
end $$;

create function invoice_file_on_line() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_importing() then perform refresh_invoice_file_flag(new.id); end if;
  return null;
end $$;
create trigger y_invoice_file_flag after insert or update of invoice_no, company_code, vendor_id, category on purchase_lines
  for each row execute function invoice_file_on_line();

create function invoice_file_changed() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select pl.id from purchase_lines pl
            where (tg_op <> 'DELETE' and pl.company_code = new.company_code and pl.vendor_id = new.vendor_id and lower(btrim(pl.invoice_no)) = lower(btrim(new.invoice_no)))
               or (tg_op <> 'INSERT' and pl.company_code = old.company_code and pl.vendor_id = old.vendor_id and lower(btrim(pl.invoice_no)) = lower(btrim(old.invoice_no))) loop
    perform refresh_invoice_file_flag(r.id);
  end loop;
  return null;
end $$;
create trigger y_invoice_file_lines after insert or update or delete on invoice_files for each row execute function invoice_file_changed();

-- ---------------------------------------------------------------- not in a shipment after N days (purchases entered from now on)
create function refresh_shipment_link_flag(p_line bigint, p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare t date := coalesce(p_today, london_today()); n int := setting_num('not_in_shipment_days', 14)::int; l record; boxed integer;
begin
  select pl.id, pl.qty, pl.category, pl.created_at, pl.invoice_date, pl.invoice_no, pl.period_month, pl.company_code, pl.shipment_id, p.name as product_name
    into l from purchase_lines pl join products p on p.id = pl.product_id where pl.id = p_line;
  if not found then return; end if;
  select coalesce(sum(qty), 0) into boxed from shipment_items where purchase_line_id = p_line;
  perform set_flag('not_in_shipment', 'warning', 'purchase_lines', l.id, l.period_month, l.company_code,
    l.category = 'stock' and l.created_at >= purchase_checks_from() and l.invoice_date is not null and t > l.invoice_date + n
      and boxed < l.qty and l.shipment_id is null,
    format('Not in a shipment after %s days: %s, %s', n, l.product_name, coalesce(l.invoice_no, 'no invoice number')));
end $$;

create function refresh_shipment_link_flags(p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from purchase_lines where created_at >= purchase_checks_from()
           union select entity_id from flags where rule = 'not_in_shipment' and status <> 'resolved' loop
    perform refresh_shipment_link_flag(r.id, p_today);
  end loop;
end $$;
grant execute on function refresh_shipment_link_flags(date) to authenticated;

create function shipment_link_on_item() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_importing() then return null; end if;
  perform refresh_shipment_link_flag(case when tg_op = 'DELETE' then old.purchase_line_id else new.purchase_line_id end);
  return null;
end $$;
create trigger y_shipment_link after insert or update or delete on shipment_items for each row execute function shipment_link_on_item();

-- ---------------------------------------------------------------- flags, cases and the nightly check
drop policy read_flags on flags;
create policy read_flags on flags for select to authenticated
  using (can_view_money() or (is_staff() and entity_type in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch')));

insert into case_rules (rule, label, creates_case, assign_to, staff_ok) values
  ('missing_invoice_file', 'No invoice attached', true, 'entered_by', true),
  ('not_in_shipment', 'Not in a shipment', false, 'entered_by', true),
  ('dispatch_not_entered', 'Daily dispatch not entered', false, 'everyone', true)
on conflict (rule) do nothing;

create or replace function entity_staff_ok(p_entity text) returns boolean language sql immutable as $$
  select p_entity in ('purchase_lines', 'shipments', 'shipment_items', 'products', 'inventory', 'dispatch')
$$;

create or replace function refresh_all_flags() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select id from purchase_lines loop perform refresh_line_flags(r.id); n := n + 1; end loop;
  for r in select id from shipments      loop perform refresh_shipment_flags(r.id); end loop;
  for r in select id from payments       loop perform refresh_payment_flags(r.id); end loop;
  for r in select id from shipment_items where short_qty > 0 or defective_qty > 0 or outcome is not null loop perform refresh_item_flags(r.id); end loop;
  for r in select product_id from inventory_items loop perform refresh_reorder_flag(r.product_id); end loop;
  for r in select id from purchase_lines where created_at >= purchase_checks_from() loop perform refresh_invoice_file_flag(r.id); end loop;
  perform refresh_shipment_link_flags();
  perform refresh_count_overdue();
  perform refresh_dispatch_flags();
  return n;
end $$;

-- the daily and on-opening checks in one call
create function refresh_daily_checks() returns void language plpgsql security definer set search_path = public as $$
begin
  perform refresh_count_overdue();
  perform refresh_dispatch_flags();
  perform refresh_shipment_link_flags();
end $$;
grant execute on function refresh_daily_checks() to authenticated;
