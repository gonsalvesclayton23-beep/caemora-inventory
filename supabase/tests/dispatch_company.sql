-- DSP-06: daily dispatch entered per company; the day's total is the sum. Runs after dispatch.sql (dee()) and costs_boxes.sql.
set role authenticated;
select test_as(dee());
select save_dispatch_day('2026-12-08', '[{"company_code":"CMR","orders":20,"units":30},{"company_code":"ARC","orders":10,"units":12},{"company_code":"GOA","orders":5,"units":5}]'::jsonb, 'printer down');
select expect((select string_agg(company_code || ':' || orders || '/' || units, ',' order by company_code) from daily_dispatch_companies where day = '2026-12-08') = 'ARC:10/12,CMR:20/30,GOA:5/5', 'DSP-06 AC1: one row per company entered');
select expect((select orders = 35 and units = 47 and note = 'printer down' and entered_by = dee() from daily_dispatch where day = '2026-12-08'), 'DSP-06 AC1: the day total is the sum of the companies, with the note');
select expect((select entered_by_name = 'Dee' and company_name is not null from v_daily_dispatch_companies where day = '2026-12-08' and company_code = 'CMR'), 'DSP-06: the view names who entered it and the company');

-- correcting: change one, clear one (blank), add one; the total follows
select save_dispatch_day('2026-12-08', '[{"company_code":"CMR","orders":22,"units":31},{"company_code":"GOA","orders":null,"units":null},{"company_code":"ALS","orders":1,"units":2}]'::jsonb, '');
select expect((select string_agg(company_code || ':' || orders, ',' order by company_code) from daily_dispatch_companies where day = '2026-12-08') = 'ALS:1,ARC:10,CMR:22', 'DSP-06 AC2: corrected, cleared and added');
select expect((select orders = 33 and units = 45 and note is null and updated_by = dee() from daily_dispatch where day = '2026-12-08'), 'DSP-06 AC2: the total follows the correction');

-- the same checks as the total: never negative, units never fewer than orders, one row per company a day
select expect_error($$select save_dispatch_day('2026-12-09', '[{"company_code":"CMR","orders":5,"units":4}]'::jsonb, null)$$, '%units_check%');
select expect_error($$select save_dispatch_day('2026-12-09', '[{"company_code":"CMR","orders":-1,"units":0}]'::jsonb, null)$$, '%orders_check%');
select expect_error($$insert into daily_dispatch_companies (day, company_code, orders, units) values ('2026-12-08', 'CMR', 1, 1)$$, '%duplicate%');
select expect_error($$select save_dispatch_day('2026-12-09', '[{"company_code":"XXX","orders":1,"units":1}]'::jsonb, null)$$, '%foreign key%');

-- a day entered as one total before (DSP-01) is replaced by the company figures when they are entered
reset role; select test_as(null);
insert into daily_dispatch (day, orders, units) values ('2026-12-07', 71, 100);
set role authenticated;
select test_as(tanvi());
select save_dispatch_day('2026-12-07', '[{"company_code":"YD","orders":40,"units":60},{"company_code":"GEN","orders":30,"units":41}]'::jsonb, null);
select expect((select orders = 70 and units = 101 from daily_dispatch where day = '2026-12-07'), 'DSP-06 AC3: an old one-total day becomes the sum of the companies');

-- a viewer can't enter; the missed-day flag clears when a day is entered per company
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$select save_dispatch_day('2026-12-06', '[{"company_code":"CMR","orders":1,"units":1}]'::jsonb, null)$$, '%row-level security%');
select test_as(clayton());
reset role;
update settings set value = '"0,1,2,3,4,5,6"' where key = 'dispatch_days';
update settings set value = '"2026-12-05"' where key = 'dispatch_tracking_from';
select refresh_dispatch_flags('2026-12-07');
set role authenticated;
select test_as(dee());
select save_dispatch_day('2026-12-05', '[{"company_code":"CMR","orders":3,"units":3}]'::jsonb, null);
select expect((select count(*) from flags where rule = 'dispatch_not_entered' and status = 'open' and entity_id = 20261205) = 0, 'DSP-06: entering per company clears the missed-day flag');
select test_as(clayton());
select expect((select count(*) from v_audit_log where table_name = 'daily_dispatch_companies') >= 6, 'DSP-06: company figures are in the Audit log');
reset role;
