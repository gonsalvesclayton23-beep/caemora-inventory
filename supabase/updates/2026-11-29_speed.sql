-- Update for the live project (29 Nov 2026): NFR-07 speed. The daily checks run once a day instead of on every Dashboard open.
-- Run AFTER 2026-11-29_dispatch_and_invoice_checks.sql. Paste into Supabase → SQL Editor → New query and Run, once.
-- If it says "relation daily_check_runs already exists", it has already been applied: nothing to do.
-- Nothing else changes: no data, flags or settings are touched.

-- NFR-07 AC4: pages no longer run the daily checks on every open. The first page opened each (UK) day runs them,
-- as does the daily job; later opens that day only record nothing and move on. Saving a count or a dispatch figure
-- still clears its flag straight away (triggers), and changing a count or dispatch day in Admin still re-checks at once.

create table daily_check_runs (
  day     date primary key,
  ran_at  timestamptz not null default now()
);
alter table daily_check_runs enable row level security;   -- written only by the function below

create function refresh_daily_checks_if_due() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into daily_check_runs (day) values (london_today()) on conflict (day) do nothing;
  if not found then return false; end if;
  perform refresh_daily_checks();
  return true;
end $$;
grant execute on function refresh_daily_checks_if_due() to authenticated;
