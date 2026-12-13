-- AGD-05..AGD-08 meeting notes and action items. Runs after agenda.sql (tanvi = India team, dee = Dispatch, clayton = super admin).
reset role;
set role authenticated;
-- AGD-08 AC1: an admin records a meeting already held; nobody else can
select test_as(tanvi());
select expect_error($$insert into meetings (meets_on) values (current_date - 40)$$, '%past%');
select test_as(clayton());
insert into meetings (meets_on) values (current_date - 40);
select expect((select count(*) = 1 from meetings where meets_on = current_date - 40), 'AGD-08 AC1: an admin records an earlier meeting');
select expect_error($$update meetings set meets_on = current_date - 41 where meets_on = current_date - 40$$, '%can''t be in the past%');

-- AGD-05 AC1: anyone signed in writes the notes; who saved last and when is kept
select test_as(dee());
insert into meeting_notes (meeting_id, notes) select id, 'Agreed to review courier rates.' from meetings where meets_on = current_date - 40;
select test_as(tanvi());
update meeting_notes set notes = notes || ' Stock count moves to Fridays.' where meeting_id = (select id from meetings where meets_on = current_date - 40);
select expect((select notes like '%Fridays.' and updated_by = tanvi() and updated_by_name is not null from v_meeting_notes
               where meeting_id = (select id from meetings where meets_on = current_date - 40)), 'AGD-05 AC1: notes saved, last by Tanvi');

-- AGD-06 AC1: an action with an owner and an optional due date; anyone can give one to anyone
insert into meeting_actions (meeting_id, action, owner_id, due_on) select id, 'Get three courier quotes', dee(), current_date + 7 from meetings where meets_on = current_date - 40;
insert into meeting_actions (meeting_id, action, owner_id) select id, 'Update the count sheet', tanvi() from meetings where meets_on = current_date - 40;
select expect((select count(*) = 2 from v_meeting_actions where owner_name is not null and created_by = tanvi()), 'AGD-06 AC1: two actions');
select expect_error($$insert into meeting_actions (meeting_id, action, owner_id) select id, ' ', tanvi() from meetings limit 1$$, '%meeting_actions_action_check%');
select expect((select count(*) >= 3 from meeting_people()), 'AGD-06 AC1: everyone can list the people to give an action to');

-- AGD-06 AC2: the owner marks it done (who and when kept); someone else's action they didn't add can't be changed
select test_as(dee());
update meeting_actions set done_at = now() where action = 'Get three courier quotes';
select expect((select done_by = dee() and done_by_name is not null from v_meeting_actions where action = 'Get three courier quotes'), 'AGD-06 AC2: the owner marks it done');
update meeting_actions set done_at = now() where action = 'Update the count sheet';
select expect((select done_at is null from meeting_actions where action = 'Update the count sheet'), 'AGD-06 AC2: not someone else''s');
delete from meeting_actions where action = 'Get three courier quotes';
select expect((select count(*) = 1 from meeting_actions where action = 'Get three courier quotes'), 'AGD-06 AC2: only whoever added it or an admin removes it');
-- reopening clears who did it
select test_as(tanvi());
update meeting_actions set done_at = null where action = 'Get three courier quotes';
select expect((select done_by is null from meeting_actions where action = 'Get three courier quotes'), 'AGD-06 AC2: reopened');

-- AGD-07: open actions across meetings
select expect((select count(*) = 2 from v_meeting_actions where done_at is null), 'AGD-07 AC1: two open actions');
reset role;
select expect((select count(*) >= 3 from audit_log where table_name in ('meeting_notes', 'meeting_actions')), 'AGD-05/06: changes are in the Audit log');
