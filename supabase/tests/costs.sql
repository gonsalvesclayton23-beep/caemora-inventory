-- OPX-01..OPX-03 (1 Dec 2026): operating costs. Admins and the super admin only. Runs after batch.sql.
reset role;
-- a daily rate for the ₹ conversion test (the daily job stores these)
insert into daily_fx_rates (rate_date, inr_per_gbp, eur_inr, eur_gbp) values ('2026-12-05', 120, 100, 0.8333) on conflict (rate_date) do update set inr_per_gbp = 120;
set role authenticated;

-- OPX-01 AC1: only admins and the super admin see or enter costs
select test_as(clayton());
insert into colleagues (name, job, company_code, currency) values ('Priya', 'Purchasing', 'CMR', 'INR'), ('Sam', 'Warehouse', 'ARC', 'GBP');
select expect((select count(*) from cost_categories where active) >= 11 and exists (select 1 from cost_categories where label = 'Stationery'), 'OPX-02: starting categories, Stationery included');
insert into operating_costs (paid_on, category, colleague_id, company_code, currency, amount, repeats_monthly)
  values ('2026-12-06', 'salaries', (select id from colleagues where name = 'Priya'), 'CMR', 'INR', 60000, true);
insert into operating_costs (paid_on, category, company_code, description, currency, amount, repeats_monthly)
  values ('2026-12-01', 'rent', 'CMR', '2 Copperfield Crescent', 'GBP', 900, true),
         ('2026-12-03', 'stationery', 'ARC', 'Labels', 'GBP', 45.5, false);
select test_as(boss());
insert into operating_costs (paid_on, category, colleague_id, company_code, currency, amount, repeats_monthly)
  values ('2026-12-28', 'salaries', (select id from colleagues where name = 'Sam'), 'ARC', 'GBP', 2100, true);
select expect((select count(*) from operating_costs where month = '2026-12-01') = 4, 'OPX-01 AC1: admin and super admin both enter');

select test_as(tanvi());
select expect((select count(*) from operating_costs) = 0 and (select count(*) from colleagues) = 0, 'OPX-01 AC1: the India team sees nothing');
select expect_error($$insert into colleagues (name, currency) values ('X', 'GBP')$$, '%row-level security%');
select expect_error($$insert into operating_costs (paid_on, category, company_code, currency, amount) values ('2026-12-01', 'rent', 'CMR', 'GBP', 1)$$, '%row-level security%');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect((select count(*) from operating_costs) = 0 and (select count(*) from v_operating_costs) = 0, 'OPX-01 AC1: a viewer sees nothing');
select test_as(dee());
select expect((select count(*) from v_operating_costs) = 0, 'OPX-01 AC1: a Dispatch login sees nothing');

-- OPX-03 AC1: ₹ converted at the day's rate (or that month's rate before daily rates began); totals in £
select test_as(clayton());
select expect((select fx_basis = 'daily' and inr_per_gbp = 120 and fx_rate_date = '2026-12-05' and amount_gbp = 500 from v_operating_costs where category = 'salaries' and currency = 'INR'),
  'OPX-03 AC1: ₹60,000 on 6 Dec at the 5 Dec rate of 120 = £500');
insert into operating_costs (paid_on, category, colleague_id, company_code, currency, amount) values ('2026-10-06', 'salaries', (select id from colleagues where name = 'Priya'), 'CMR', 'INR', 62500);
select expect((select fx_basis = 'monthly' and amount_gbp = round(62500 / (select inr_per_gbp from v_fx where month = '2026-10-01'), 2) from v_operating_costs where paid_on = '2026-10-06'),
  'OPX-03 AC1: before daily rates began, that month''s rate');
select expect((select amount_gbp = 900 and inr_per_gbp is null from v_operating_costs where category = 'rent'), 'OPX-03: £ costs stay as they are');

-- OPX-02 AC2: rules
select expect_error($$insert into operating_costs (paid_on, category, company_code, currency, amount) values ('2026-12-01', 'rent', 'CMR', 'GBP', -1)$$, '%operating_costs_amount_check%');
select expect_error($$insert into operating_costs (paid_on, category, company_code, currency, amount) values ('2026-12-01', 'salaries', 'CMR', 'GBP', 100)$$, '%salary_needs_colleague%');
select expect_error($$insert into operating_costs (paid_on, category, company_code, currency, amount) values ('2026-12-01', 'rent', null, 'GBP', 100)$$, '%company_code%');

-- OPX-01 AC2: a colleague who has left keeps their past salaries; can't be deleted while they have any
update colleagues set active = false, left_on = '2026-12-31' where name = 'Sam';
select expect((select count(*) from operating_costs where colleague_id = (select id from colleagues where name = 'Sam')) = 1, 'OPX-01 AC2: past salaries kept');
select expect_error($$delete from colleagues where name = 'Priya'$$, '%foreign key%');

-- OPX-02 AC3: copy last month: the regular costs (repeats monthly) of December into January, same day; not twice; not for leavers
select expect(copy_costs_to_month('2026-12-01', '2027-01-01') = 2, 'OPX-02 AC3: Priya''s salary and the rent copied (Sam has left; stationery doesn''t repeat)');
select expect((select count(*) from operating_costs where month = '2027-01-01' and paid_on in ('2027-01-06', '2027-01-01') and repeats_monthly) = 2, 'OPX-02 AC3: same day of the month, still repeating');
select expect(copy_costs_to_month('2026-12-01', '2027-01-01') = 0, 'OPX-02 AC3: copying again adds nothing');
select test_as(tanvi());
select expect_error($$select copy_costs_to_month('2026-12-01', '2027-02-01')$$, '%Only an admin%');

-- OPX-01 AC3: every change in the audit log, with who
select test_as(clayton());
update operating_costs set amount = 950 where category = 'rent' and month = '2026-12-01';
reset role;
select expect((select count(*) from audit_log where table_name = 'operating_costs' and action = 'UPDATE' and changed_by = clayton()
                and (old_data ->> 'amount')::numeric = 900 and (new_data ->> 'amount')::numeric = 950) = 1, 'OPX-01 AC3: change recorded with who');
select expect((select count(*) from audit_log where table_name = 'colleagues' and action = 'UPDATE') >= 1, 'OPX-01 AC3: colleague changes recorded');
