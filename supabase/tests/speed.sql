-- NFR-07. Runs after dispatch.sql.
reset role;
delete from daily_check_runs;
set role authenticated;

-- AC4: the daily checks run once a day, on the first page opened, not on every open
select test_as(clayton());
select expect(refresh_daily_checks_if_due(), 'NFR-07 AC4: the first open of the day runs the daily checks');
select expect(not refresh_daily_checks_if_due(), 'NFR-07 AC4: later opens the same day do not run them again');
select test_as(dee());
select expect(not refresh_daily_checks_if_due(), 'NFR-07 AC4: a Dispatch login can open the dashboard (nothing to run)');
select expect_error($$insert into daily_check_runs (day) values ('2026-12-01')$$, '%row-level security%');

-- AC4: the next day, they run again
reset role;
update daily_check_runs set day = day - 1;
set role authenticated;
select test_as(clayton());
select expect(refresh_daily_checks_if_due(), 'NFR-07 AC4: they run again the next day');
reset role;
