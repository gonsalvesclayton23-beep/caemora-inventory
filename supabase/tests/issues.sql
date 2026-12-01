-- FLG-05 (1 Dec 2026): Flags and Cases become one "Issues" tab; an admin can turn any warning into a to-do. Runs after owners.sql.
reset role;
-- a warning that doesn't create a case by itself (courier changed), on an India-team purchase line
select set_flag('courier_change', 'warning', 'purchase_lines', (select min(id) from purchase_lines where invoice_no = 'PE-G1'), '2027-01-01', 'ARC', true, 'Courier changed: test line');
create or replace function test_flag(p_msg text) returns bigint language sql security definer as $$ select id from flags where message = p_msg $$;
grant execute on function test_flag(text) to authenticated;
set role authenticated;

select test_as(clayton());
select expect(not exists (select 1 from cases where flag_id = test_flag('Courier changed: test line')), 'FLG-05: a warning has no to-do by itself');
-- AC4: only an admin assigns
select test_as(tanvi());
select expect_error($$select assign_flag(test_flag('Courier changed: test line'), tanvi(), null)$$, '%Only an admin%');
-- AC4: an admin turns the warning into a to-do for Tanvi, with a due date and a note
select test_as(clayton());
select assign_flag(test_flag('Courier changed: test line'), tanvi(), 'Check with Peace why the courier went up');
select expect((select assigned_to = tanvi() and status = 'open' and staff_ok and due_on > london_today() and title = 'Courier changed: test line'
                from cases where flag_id = test_flag('Courier changed: test line')), 'FLG-05 AC4: a to-do for Tanvi, due in working days');
select expect((select note like '%Check with Peace%' and by = clayton() and to_user = tanvi() from case_events
                where case_id = (select id from cases where flag_id = test_flag('Courier changed: test line')) and kind = 'created'), 'FLG-05 AC4: who assigned it, and the note, in the history');
select expect_error($$select assign_flag(test_flag('Courier changed: test line'), clayton(), null)$$, '%already a to-do%');
-- AC6: Tanvi sees it in her to-dos
select test_as(tanvi());
select expect((select count(*) from v_my_cases where flag_id = test_flag('Courier changed: test line')) = 1, 'FLG-05 AC6: in Tanvi''s to-dos');
-- a money warning can only go to an admin
reset role;
select set_flag('price_change', 'warning', 'payments', 999001, '2027-01-01', 'ARC', true, 'Payment without reference: test');
set role authenticated;
select test_as(clayton());
select expect_error($$select assign_flag(test_flag('Payment without reference: test'), tanvi(), null)$$, '%only go to an admin%');
select assign_flag(test_flag('Payment without reference: test'), clayton(), null);
select expect((select not staff_ok and assigned_to = clayton() from cases where flag_id = test_flag('Payment without reference: test')), 'FLG-05: a money to-do stays with admins');
-- when the problem is fixed (the flag clears) the to-do closes by itself, as other cases do
reset role;
select set_flag('courier_change', 'warning', 'purchase_lines', (select min(id) from purchase_lines where invoice_no = 'PE-G1'), '2027-01-01', 'ARC', false, '');
select expect((select status = 'resolved' and resolution = 'fix' from cases where flag_id = test_flag('Courier changed: test line')), 'FLG-05: fixed, so the to-do closed itself');
-- a resolved warning can't be assigned
set role authenticated;
select test_as(clayton());
select expect_error($$select assign_flag(test_flag('Courier changed: test line'), tanvi(), null)$$, '%already resolved%');
reset role;
