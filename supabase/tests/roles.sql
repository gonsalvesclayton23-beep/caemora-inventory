-- ROLE-01: the super admin. Runs after speed.sql.
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b5', 'boss@example.test'),
                                          ('00000000-0000-0000-0000-0000000000b6', 'newlogin@example.test') on conflict (id) do nothing;   -- the super admin may exist from sales.sql
update profiles set role = 'super_admin', active = true, full_name = 'Boss' where id = '00000000-0000-0000-0000-0000000000b5';
create or replace function boss() returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000b5'::uuid $$;
create or replace function newlogin() returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000b6'::uuid $$;
grant execute on function boss(), newlogin() to authenticated;
set role authenticated;

-- AC1: the super admin can do everything an admin can
select test_as(boss());
select expect(is_admin() and is_super_admin() and is_staff() and can_view_money() and can_dispatch(), 'ROLE-01 AC1: super admin has every admin right');
select expect((select count(*) from v_audit_log) > 0, 'ROLE-01 AC1: super admin sees the audit log');
insert into products (name) values ('Super admin test product');
select expect(can_take_case(boss(), false), 'ROLE-01 AC1: super admin can be given any case');
select test_as(clayton());
select expect(is_admin() and not is_super_admin(), 'ROLE-01 AC1: an admin is not the super admin');

-- AC2: only the super admin changes logins
select test_as(clayton());
update profiles set active = true, role = 'viewer' where id = newlogin();
select expect((select not active and role = 'data_entry' from profiles where id = newlogin()), 'ROLE-01 AC2: an admin cannot activate a new login');
update profiles set role = 'admin' where id = newlogin();
update profiles set role = 'data_entry' where id = tanvi();
update profiles set full_name = 'Renamed' where id = tanvi();
select expect((select role = 'data_entry' from profiles where id = newlogin()) and (select role = 'data_entry' and full_name = 'Tanvi' from profiles where id = tanvi()),
  'ROLE-01 AC2: an admin cannot change any login');
update profiles set role = 'super_admin' where id = clayton();
update profiles set active = false where id = boss();
select expect((select role = 'admin' from profiles where id = clayton()) and (select active from profiles where id = boss()), 'ROLE-01 AC2: an admin cannot promote themselves or touch the super admin');
select expect((select count(*) from profiles) > 1, 'ROLE-01: admins still see the users list');

select test_as(boss());
update profiles set active = true, role = 'viewer' where id = newlogin();
select expect((select active and role = 'viewer' from profiles where id = newlogin()), 'ROLE-01 AC2: the super admin activates a login and sets its role');
update profiles set role = 'admin' where id = newlogin();
select expect((select role = 'admin' from profiles where id = newlogin()), 'ROLE-01 AC2: the super admin makes someone an admin');
update profiles set role = 'data_entry', active = false where id = newlogin();
select expect((select role = 'data_entry' and not active from profiles where id = newlogin()), 'ROLE-01 AC2: the super admin demotes and deactivates an admin');
update profiles set full_name = 'Boss Man' where id = boss();
select expect((select full_name = 'Boss Man' from profiles where id = boss()), 'ROLE-01: the super admin can change their own name');

-- AC3: exactly one super admin, who cannot be demoted or deactivated
select expect_error($$update profiles set role = 'super_admin' where id = clayton()$$, '%only be one super admin%');
select expect_error($$update profiles set role = 'admin' where id = boss()$$, '%super admin can''t be demoted or deactivated%');
select expect_error($$update profiles set active = false where id = boss()$$, '%super admin can''t be demoted or deactivated%');

-- AC4: only the super admin overrides the monthly rate
select test_as(clayton());
select expect((select count(*) from fx_rates) > 0, 'ROLE-01 AC4: an admin still sees the monthly rates');
select expect_error($$insert into fx_rates (month, inr_per_gbp, source) values ('2026-12-01', 120, 'manual')$$, '%row-level security%');
update fx_rates set inr_per_gbp = 1 where month = '2026-10-01';
select expect((select inr_per_gbp <> 1 from fx_rates where month = '2026-10-01'), 'ROLE-01 AC4: an admin cannot change a monthly rate');
select test_as(boss());
insert into fx_rates (month, inr_per_gbp, source) values ('2026-12-01', 120, 'manual');
select expect((select inr_per_gbp = 120 from fx_rates where month = '2026-12-01'), 'ROLE-01 AC4: the super admin overrides a month');
delete from fx_rates where month = '2026-12-01';

-- AC6: kept in the audit log with who
select expect((select count(*) from audit_log where table_name = 'profiles' and action = 'UPDATE' and changed_by = boss() and row_key = newlogin()::text) >= 3, 'ROLE-01 AC6: login changes recorded with who');
select expect((select count(*) from audit_log where table_name = 'fx_rates' and changed_by = boss()) = 2, 'ROLE-01 AC6: rate override and its removal recorded with who');

-- a direct database fix (Supabase SQL editor) can still hand the role over if ever needed
reset role;
select test_as(null);   -- as in the Supabase SQL editor: no app login
update profiles set role = 'admin' where id = boss();
update profiles set role = 'super_admin' where id = boss();
