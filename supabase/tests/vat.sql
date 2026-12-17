-- SAL-05 / SAL-06 VAT quarters and VAT paid. Runs after cost_lock_attendance.sql.
-- clayton = admin, tanvi = India team, ...0c = viewer, dee = Dispatch login.
reset role; select test_as(null);
set role authenticated;

-- SAL-06 AC1: quarters are Mar/Jun/Sep/Dec unless an admin changes them
select test_as(clayton());
select expect((select vat_quarter_end = 3 from companies where code = 'CMR'), 'SAL-06 AC1: Mar/Jun/Sep/Dec by default');
select set_vat_quarters('ARC', 1::smallint);
select expect((select vat_quarter_end = 1 from companies where code = 'ARC'), 'SAL-06 AC1: an admin changes the quarters');
select expect_error($$select set_vat_quarters('ARC', 4::smallint)$$, '%three sets%');
select test_as(tanvi());
select expect_error($$select set_vat_quarters('CMR', 2::smallint)$$, '%Only an admin%');

-- SAL-05 AC2: an admin records a quarter as paid; who and when come from the database
select test_as(clayton());
insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on, reference, recorded_by, recorded_at)
values ('CMR', '2026-09-30', 2250.04, '2026-11-05', '  HMRC ref 123 ', tanvi(), '2020-01-01');
select expect((select recorded_by = clayton() and recorded_at > '2026-01-01' and reference = 'HMRC ref 123' from vat_payments where company_code = 'CMR'),
              'SAL-05 AC2: recorded by the admin, now, reference tidied');
select expect((select recorded_by_name is not null from v_vat_payments where company_code = 'CMR'), 'SAL-05 AC2: the view names who recorded it');
select expect_error($$insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on) values ('CMR', '2026-09-30', 1, '2026-11-06')$$, '%duplicate%');
select expect_error($$insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on) values ('CMR', '2026-09-15', 1, '2026-11-06')$$, '%quarter_end%');
select expect_error($$insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on) values ('ARC', '2026-10-31', 1, '2026-10-20')$$, '%after the quarter ends%');
select expect_error($$insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on) values ('ARC', '2026-10-31', 1, current_date + 1)$$, '%future%');

-- only admins record it; money viewers see it; the India team and Dispatch logins don't
select test_as(tanvi());
select expect_error($$insert into vat_payments (company_code, quarter_end, amount_gbp, paid_on) values ('ARC', '2026-10-31', 1, '2026-11-20')$$, '%row-level security%');
select expect((select count(*) = 0 from vat_payments), 'SAL-05: the India team does not see VAT paid');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect((select count(*) = 1 from vat_payments), 'SAL-05: a viewer sees VAT paid');
select test_as(dee());
select expect((select count(*) = 0 from vat_payments), 'SAL-05: a Dispatch login does not see VAT paid');

-- it can be undone, and every change is in the Audit log
select test_as(clayton());
delete from vat_payments where company_code = 'CMR';
select expect((select count(*) = 0 from vat_payments), 'SAL-05 AC2: undone');
reset role;
select expect((select count(*) >= 2 from audit_log where table_name = 'vat_payments'), 'SAL-05 AC2: in the Audit log');
