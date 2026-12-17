-- PRD-29 cost and courier locked (super admin changes them; anyone else asks, with a reason); AGD-11 confirming you'll attend.
-- Runs after payment_change.sql. tanvi = India team (data entry), clayton = admin, '...b5' = Boss, the super admin.
reset role; select test_as(null);
set role authenticated;
select test_as(clayton());
insert into products (name, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency)
values ('PRD-29 pen', 80, 'INR', 55, 'INR');
select id as p29 from products where name = 'PRD-29 pen' \gset

-- AC1: once entered, an admin's change is held for the super admin, with the reason given
select expect(change_unit_costs(:p29, '{"price": 90, "price_currency": "INR", "courier": 55, "courier_currency": "INR", "reason": "Supplier put the price up"}') = 'held',
              'PRD-29 AC1: an admin''s change waits');
select expect((select agreed_unit_price = 80 from products where id = :p29), 'PRD-29 AC1: the locked figure stays');
select expect((select reason = 'Supplier put the price up' and status = 'pending' from price_change_requests where kind = 'rate_card' and entity_id = :p29),
              'PRD-29 AC1: the request keeps its reason');
-- AC2: the India team can ask too (before, they could not change it at all); a reason is needed
select test_as(tanvi());
select expect_error(format($$select change_unit_costs(%s, '{"price": 85, "price_currency": "INR", "courier": 50, "courier_currency": "INR"}')$$, :p29), '%reason%');
select expect(change_unit_costs(:p29, '{"price": 85, "price_currency": "INR", "courier": 50, "courier_currency": "INR", "reason": "New rate card"}') = 'held',
              'PRD-29 AC2: the India team''s request waits for the super admin');
select expect((select agreed_unit_price = 80 and agreed_courier_per_unit = 55 from products where id = :p29), 'PRD-29 AC2: nothing changes until approved');
select expect((select count(*) = 1 and bool_and(reason = 'New rate card') from v_price_change_requests where entity_id = :p29 and status = 'pending'),
              'PRD-29 AC2: it replaces the earlier request, shown with its reason');
-- still no direct change by the India team
select expect_error(format($$update products set agreed_unit_price = 1, agreed_price_currency = 'GBP' where id = %s$$, :p29), '%reason%');
-- AC3: the super admin changes it straight away
select test_as('00000000-0000-0000-0000-0000000000b5');
select expect(change_unit_costs(:p29, '{"price": 82, "price_currency": "INR", "courier": 55, "courier_currency": "INR"}') = 'saved', 'PRD-29 AC3: the super admin saves at once');
select expect((select agreed_unit_price = 82 from products where id = :p29), 'PRD-29 AC3: changed');

-- AGD-11 AC2: confirm you'll attend; the time is the database's; confirming takes back "can't make it" and the other way round
reset role;
insert into meetings (meets_on, starts_at) values (current_date + 25, '10:00');
set role authenticated;
select test_as(tanvi());
insert into meeting_apologies (meeting_id) select id from meetings where meets_on = current_date + 25;
insert into meeting_confirmations (meeting_id, confirmed_at) select id, '2020-01-01' from meetings where meets_on = current_date + 25;
select expect((select confirmed_at > now() - interval '1 minute' and person_name is not null from v_meeting_confirmations
                where person_id = tanvi() and meeting_id = (select id from meetings where meets_on = current_date + 25)), 'AGD-11 AC2: confirmed now');
select expect((select count(*) = 0 from meeting_apologies where person_id = tanvi() and meeting_id = (select id from meetings where meets_on = current_date + 25)),
              'AGD-11 AC2: confirming takes back "can''t make it"');
insert into meeting_apologies (meeting_id, reason) select id, 'Clash' from meetings where meets_on = current_date + 25;
select expect((select count(*) = 0 from meeting_confirmations where person_id = tanvi() and meeting_id = (select id from meetings where meets_on = current_date + 25)),
              'AGD-11 AC2: "can''t make it" takes back the confirmation');
-- not for someone else (admins can)
select expect_error($$insert into meeting_confirmations (meeting_id, person_id) select id, dee() from meetings where meets_on = current_date + 25$$, '%row-level security%');
select test_as(clayton());
insert into meeting_confirmations (meeting_id, person_id) select id, dee() from meetings where meets_on = current_date + 25;
select expect((select confirmed_by = clayton() from meeting_confirmations where person_id = dee()), 'AGD-11 AC2: an admin confirms for someone, recorded as by them');
