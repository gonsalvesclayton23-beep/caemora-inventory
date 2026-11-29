-- SAL-01: only the super admin enters sales; everyone reads them. Runs after roles.sql (the super admin exists).
set role authenticated;
select test_as(boss());
insert into company_sales (company_code, month, amount_gbp)
  select code, '2026-10-01', 1000 from companies where code in ('CMR', 'ARC', 'YD', 'GOE', 'GOA', 'GEN', 'ALS')
  on conflict (company_code, month) do update set amount_gbp = excluded.amount_gbp;
select expect((select sum(amount_gbp) from company_sales where month = '2026-10-01') = 7000, 'SAL-01 AC3: the super admin enters all seven companies (Group £7,000)');
update company_sales set amount_gbp = 1100 where company_code = 'GEN' and month = '2026-10-01';

-- AC2: an admin is refused (as are the India team, viewers and Dispatch logins)
select test_as(clayton());
select expect_error($$insert into company_sales (company_code, month, amount_gbp) values ('ALS', '2026-09-01', 1)$$, '%row-level security%');
update company_sales set amount_gbp = 1 where company_code = 'CMR' and month = '2026-10-01';
delete from company_sales where company_code = 'ARC' and month = '2026-10-01';
select expect((select count(*) from company_sales where month = '2026-10-01') = 7 and (select amount_gbp from company_sales where company_code = 'CMR' and month = '2026-10-01') = 1000,
  'SAL-01 AC2: an admin cannot enter, change or delete sales');
select test_as(dee());
select expect((select count(*) from company_sales where month = '2026-10-01') = 7, 'SAL-01 AC1: a Dispatch login can see sales');
select expect_error($$insert into company_sales (company_code, month, amount_gbp) values ('ALS', '2026-09-01', 1)$$, '%row-level security%');

-- AC4: kept in the audit log with who
reset role;
select expect((select count(*) from audit_log where table_name = 'company_sales' and action = 'UPDATE' and changed_by = boss()
                and (old_data ->> 'amount_gbp')::numeric = 1000 and (new_data ->> 'amount_gbp')::numeric = 1100) = 1, 'SAL-01 AC4: changes in the Audit log with who');
