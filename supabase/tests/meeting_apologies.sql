-- AGD-09 "I can't make it". Runs after meeting_notes.sql (tanvi = India team, dee = Dispatch, clayton = super admin).
reset role;
insert into meetings (meets_on, starts_at) values (current_date + 20, '10:00');
set role authenticated;
-- AC1: you mark yourself unavailable; the time is the database's, whatever is sent
select test_as(dee());
insert into meeting_apologies (meeting_id, reason, marked_at) select id, 'On leave', '2020-01-01' from meetings where meets_on = current_date + 20;
select expect((select marked_at > now() - interval '1 minute' and person_id = dee() and not late from v_meeting_apologies
               where meeting_id = (select id from meetings where meets_on = current_date + 20)), 'AGD-09 AC1: marked now, on time');
-- changing the reason keeps the time first marked
update meeting_apologies set reason = 'Holiday', marked_at = now() + interval '30 days' where person_id = dee();
select expect((select reason = 'Holiday' and marked_at < now() + interval '1 minute' from meeting_apologies where person_id = dee()), 'AGD-09 AC1: the time can''t be changed');
-- once only per meeting, and not for someone else
select expect_error($$insert into meeting_apologies (meeting_id) select id from meetings where meets_on = current_date + 20$$, '%duplicate%');
select expect_error($$insert into meeting_apologies (meeting_id, person_id) select id, tanvi() from meetings where meets_on = current_date + 20$$, '%row-level security%');
-- AC3: I can make it after all: taking it back
select test_as(tanvi());
insert into meeting_apologies (meeting_id) select id from meetings where meets_on = current_date + 20;
delete from meeting_apologies where person_id = dee();
select expect((select count(*) = 1 from meeting_apologies where person_id = dee()), 'AGD-09 AC3: not someone else''s');
delete from meeting_apologies where person_id = tanvi();
select expect((select count(*) = 0 from meeting_apologies where person_id = tanvi()), 'AGD-09 AC3: taken back');

-- AC2: less than 24 hours before the start is late notice (no start time = 09:00 UK)
reset role;
insert into meetings (meets_on) values (current_date + 1);
set role authenticated;
select test_as(tanvi());
insert into meeting_apologies (meeting_id) select id from meetings where meets_on = current_date + 1;
select expect((select late = (now() > deadline) and meeting_starts = ((current_date + 1) + time '09:00') at time zone 'Europe/London'
               from v_meeting_apologies where person_id = tanvi() and meeting_id = (select id from meetings where meets_on = current_date + 1)),
              'AGD-09 AC2: late when marked after 09:00 UK the day before');
reset role;
alter table meeting_apologies disable trigger a_meeting_apology;
update meeting_apologies set marked_at = meeting_starts(current_date + 20, '10:00') - interval '23 hours' where person_id = dee();
select expect((select late from v_meeting_apologies where person_id = dee()), 'AGD-09 AC2: 23 hours before is late notice');
update meeting_apologies set marked_at = meeting_starts(current_date + 20, '10:00') - interval '25 hours' where person_id = dee();
select expect((select not late from v_meeting_apologies where person_id = dee()), 'AGD-09 AC2: 25 hours before is on time');
alter table meeting_apologies enable trigger a_meeting_apology;

-- AC4: an admin marks someone who phoned in; after the meeting day it is kept as it was
set role authenticated;
select test_as(clayton());
insert into meeting_apologies (meeting_id, person_id, reason) select id, tanvi(), 'Phoned in' from meetings where meets_on = current_date + 20;
select expect((select marked_by = clayton() and person_id = tanvi() from meeting_apologies where reason = 'Phoned in'), 'AGD-09 AC4: an admin marks someone else');
reset role;
alter table meetings disable trigger a_meeting_date;
update meetings set meets_on = current_date - 60 where meets_on = current_date + 20;
alter table meetings enable trigger a_meeting_date;
set role authenticated;
select test_as(dee());
select expect_error($$delete from meeting_apologies where person_id = dee()$$, '%has taken place%');
reset role;
select expect((select count(*) >= 3 from audit_log where table_name = 'meeting_apologies'), 'AGD-09: changes are in the Audit log');
