-- Update for the live project (29 Nov 2026): DSP-04 units dispatched alongside merchant fulfilled orders.
-- Run AFTER 2026-11-29_super_admin_part2.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "column units of relation daily_dispatch already exists", it has already been applied: nothing to do.
-- Days already entered keep their orders; they just have no units.

-- DSP-04: units dispatched alongside orders. Required for every day from now on and never fewer than orders
-- (an order is at least one unit). Days entered before this have no units and stay as they are; correcting one needs its units.
alter table daily_dispatch add column units integer;
alter table daily_dispatch add constraint daily_dispatch_units_check check (units >= orders);
alter table daily_dispatch add constraint daily_dispatch_units_required check (units is not null) not valid;

-- the view lists its columns when made, so it is made again to include units
create or replace view v_daily_dispatch with (security_invoker = true) as
select d.id, d.day, d.orders, d.note, d.entered_by, d.entered_at, d.updated_by, d.updated_at,
       person_name(d.entered_by) as entered_by_name, person_name(d.updated_by) as updated_by_name, d.units
  from daily_dispatch d;
