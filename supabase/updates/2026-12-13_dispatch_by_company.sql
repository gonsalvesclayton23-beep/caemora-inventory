-- ============================================================================================================
-- 13 Dec 2026 — DSP-06: Daily dispatch entered per company (Caemora, ARC, Youdent, Goenche, Goasales, Gentech, Al Store).
-- Paste the whole file into the Supabase SQL editor and press Run. Run it once, after 2026-12-12c_inventory_cae.sql.
-- It adds a table for each company's daily orders and units; the day's total becomes their sum. No existing data changes:
-- days already entered as one total stay as they are until someone enters that day per company.
-- ============================================================================================================

-- 13 Dec 2026: DSP-06 daily dispatch entered per company (CMR, ARC, YD, GOE, GOA, GEN, ALS).
-- Each company's orders and units for a day are kept in daily_dispatch_companies; the day's row in daily_dispatch stays the
-- total (the sum of the companies), so the dashboard chart, the missed-day flag and older one-total days keep working.

create table daily_dispatch_companies (
  id            bigint generated always as identity primary key,
  day           date not null,
  company_code  text not null references companies (code),
  orders        integer not null constraint daily_dispatch_companies_orders_check check (orders >= 0),
  units         integer not null,
  constraint daily_dispatch_companies_units_check check (units >= orders),
  entered_by    uuid references profiles (id) default auth.uid(),
  entered_at    timestamptz not null default now(),
  updated_by    uuid references profiles (id),
  updated_at    timestamptz,
  unique (day, company_code)
);
create trigger b_daily_dispatch_companies before insert or update on daily_dispatch_companies for each row execute function daily_dispatch_touch();
alter table daily_dispatch_companies enable row level security;
create policy read_all on daily_dispatch_companies for select to authenticated using (is_active_user());
create policy dispatch_insert on daily_dispatch_companies for insert to authenticated with check (can_dispatch());
create policy dispatch_update on daily_dispatch_companies for update to authenticated using (can_dispatch()) with check (can_dispatch());
create policy dispatch_delete on daily_dispatch_companies for delete to authenticated using (can_dispatch());
grant select, insert, update, delete on daily_dispatch_companies to authenticated;
create trigger z_audit after insert or update or delete on daily_dispatch_companies for each row execute function write_audit();

-- the day's total = the sum of its companies (a day with no company figures left is removed)
create function sync_dispatch_total() returns trigger language plpgsql security definer set search_path = public as $$
declare d date := coalesce(new.day, old.day); n int; o int; u int;
begin
  select count(*), sum(orders), sum(units) into n, o, u from daily_dispatch_companies where day = d;
  if n = 0 then
    delete from daily_dispatch where day = d;
  else
    insert into daily_dispatch (day, orders, units) values (d, o, u)
    on conflict (day) do update set orders = excluded.orders, units = excluded.units
      where (daily_dispatch.orders, daily_dispatch.units) is distinct from (excluded.orders, excluded.units);
  end if;
  return null;
end $$;
create trigger y_dispatch_total after insert or update or delete on daily_dispatch_companies for each row execute function sync_dispatch_total();

-- save one day: each company's orders and units (null = clear that company), and the day's note. Runs as the user (RLS applies).
create function save_dispatch_day(p_day date, p_rows jsonb, p_note text) returns void language plpgsql set search_path = public as $$
declare r jsonb; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_day is null then raise exception 'Choose the day'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    if r->>'orders' is null then
      delete from daily_dispatch_companies where day = p_day and company_code = r->>'company_code';
    else
      insert into daily_dispatch_companies (day, company_code, orders, units)
      values (p_day, r->>'company_code', (r->>'orders')::int, (r->>'units')::int)
      on conflict (day, company_code) do update set orders = excluded.orders, units = excluded.units
        where (daily_dispatch_companies.orders, daily_dispatch_companies.units) is distinct from (excluded.orders, excluded.units);
    end if;
  end loop;
  update daily_dispatch set note = v_note where day = p_day and note is distinct from v_note;
end $$;
grant execute on function save_dispatch_day(date, jsonb, text) to authenticated;

create view v_daily_dispatch_companies with (security_invoker = true) as
select d.id, d.day, d.company_code, c.name as company_name, d.orders, d.units, d.entered_by, d.entered_at, d.updated_by, d.updated_at,
       person_name(d.entered_by) as entered_by_name, person_name(d.updated_by) as updated_by_name
  from daily_dispatch_companies d join companies c on c.code = d.company_code;
grant select on v_daily_dispatch_companies to authenticated;
