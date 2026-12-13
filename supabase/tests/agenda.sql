-- AGD-01..AGD-04 the Agenda tab. Runs after dispatch.sql (tanvi = India team, dee = Dispatch, clayton = super admin).
reset role;
set role authenticated;
-- AGD-04 AC1: with no meetings yet, the next one is the first Monday of next month; asking again gives the same one
select test_as(tanvi());
select next_meeting();
select expect((select meets_on >= (now() at time zone 'Europe/London')::date and extract(isodow from meets_on) = 1
                 and meets_on = (select meets_on from meetings where id = next_meeting()) and title = 'Caemora Group core meeting'
               from meetings where id = next_meeting()), 'AGD-04 AC1: the first meeting is the first Monday of next month');
select expect((select count(*) = 1 from meetings), 'AGD-04 AC1: asking again does not make another');

-- AGD-02 AC1: anyone signed in adds their own topic with the time they need
insert into agenda_items (meeting_id, topic, minutes) values (next_meeting(), 'India team stock counts', 10);
select test_as(dee());
insert into agenda_items (meeting_id, topic, minutes, notes) values (next_meeting(), 'Dispatch volumes', 5, 'December peak');
select expect((select count(*) = 2 and sum(minutes) = 15 from v_agenda_items where meeting_id = next_meeting()), 'AGD-02 AC1: two topics, 15 minutes');
select expect((select person_name is not null from v_agenda_items where topic = 'Dispatch volumes'), 'AGD-02 AC1: the name is shown');
-- AGD-02 AC2: a topic and 1 to 120 minutes are required; not for someone else unless an admin
select expect_error($$insert into agenda_items (meeting_id, topic, minutes) values (next_meeting(), '  ', 5)$$, '%agenda_items_topic_check%');
select expect_error($$insert into agenda_items (meeting_id, topic, minutes) values (next_meeting(), 'Too long', 121)$$, '%agenda_items_minutes_check%');
select expect_error($$insert into agenda_items (meeting_id, topic, minutes) values (next_meeting(), 'Too short', 0)$$, '%agenda_items_minutes_check%');
select expect_error($$insert into agenda_items (meeting_id, person_id, topic, minutes) values (next_meeting(), tanvi(), 'For Tanvi', 5)$$, '%row-level security%');

-- AGD-03 AC1: you change and remove your own topics, not other people's
update agenda_items set minutes = 20 where topic = 'India team stock counts';
select expect((select minutes = 10 from agenda_items where topic = 'India team stock counts'), 'AGD-03 AC1: someone else''s topic is not changed');
update agenda_items set minutes = 8 where topic = 'Dispatch volumes';
select expect((select minutes = 8 and updated_at is not null from agenda_items where topic = 'Dispatch volumes'), 'AGD-03 AC1: my own topic is changed');
delete from agenda_items where topic = 'India team stock counts';
select expect((select count(*) = 1 from agenda_items where topic = 'India team stock counts'), 'AGD-03 AC1: someone else''s topic is not removed');

-- AGD-04 AC2: only admins change the date, never into the past
select meets_on as m0 from meetings \gset
update meetings set meets_on = meets_on + 7;
select expect((select meets_on = :'m0'::date from meetings), 'AGD-04 AC2: a non-admin can''t move the meeting');
select test_as(clayton());
update meetings set meets_on = meets_on + 3, starts_at = '10:30';
select expect((select starts_at = '10:30' from meetings), 'AGD-04 AC2: an admin moves the meeting and sets the time');
select expect_error($$update meetings set meets_on = current_date - 1$$, '%can''t be in the past%');
-- admins add a topic for someone else (AGD-02 AC3)
insert into agenda_items (meeting_id, person_id, topic, minutes) values (next_meeting(), tanvi(), 'Supplier prices', 15);
select expect((select person_id = tanvi() and created_by = clayton() from agenda_items where topic = 'Supplier prices'), 'AGD-02 AC3: an admin adds a topic for a colleague');

-- AGD-03 AC2: a meeting that has taken place keeps its agenda; the next meeting is one month after it
reset role;
alter table meetings disable trigger a_meeting_date;
update meetings set meets_on = current_date - 10;
alter table meetings enable trigger a_meeting_date;
set role authenticated;
select test_as(dee());
select next_meeting();
select expect_error($$update agenda_items set minutes = 9 where topic = 'Dispatch volumes'$$, '%has taken place%');
select expect_error($$delete from agenda_items where topic = 'Dispatch volumes'$$, '%has taken place%');
select expect((select meets_on = (select (min(meets_on) + interval '1 month')::date from meetings)
               from meetings where id = next_meeting()), 'AGD-04 AC1: the next meeting is one month after the last');
select expect((select count(*) = 0 from agenda_items where meeting_id = next_meeting()), 'AGD-01 AC2: the new meeting starts with an empty agenda');
-- the audit log keeps every change
reset role;
select expect((select count(*) >= 4 from audit_log where table_name in ('meetings', 'agenda_items')), 'AGD: changes are in the Audit log');
