-- PRD-22 product variants (packs of 2..N) and PUR-15 a box with no tracking number is flagged. Runs after cases.sql.
reset role;
insert into products (name) values ('PRD-22 floss'), ('PRD-22 other');
set role authenticated;
select test_as(tanvi());
-- AC1: staff add a pack of 2 and a pack of 3 under the base product
-- PRD-24 (21 Dec 2026): a variant now needs its label, and takes the base's CAE ID with a letter (tested in categories_variants.sql)
insert into products (name, variant_of, pack_size, variant_label) select 'PRD-22 floss - Pack of 2', id, 2, 'Pack of 2' from products where name = 'PRD-22 floss';
insert into products (name, variant_of, pack_size, variant_label) select 'PRD-22 floss - Pack of 3', id, 3, 'Pack of 3' from products where name = 'PRD-22 floss';
select expect((select count(*) = 2 and bool_and(cae_code is not null) from products where variant_of = (select id from products where name = 'PRD-22 floss')),
              'PRD-22 AC1: two variants linked to the base, each with its own CAE ID');
-- the same variant twice, a variant of a variant, a pack size without a parent, or a pack of 0 are refused
-- PRD-24 (21 Dec 2026): duplicates are by variant name now (two variants can share a pack size, e.g. two colours);
-- a pack of 1 ("Single unit") is allowed; a product can't change parent, so "has its own variants" became "can't move"
select expect_error($$insert into products (name, variant_of, pack_size, variant_label) select 'PRD-22 floss twin pack', id, 2, 'pack of 2' from products where name = 'PRD-22 floss'$$, '%already has a variant%');
select expect_error($$insert into products (name, variant_of, pack_size, variant_label) select 'PRD-22 floss - Pack of 2 x2', id, 2, 'x2' from products where name = 'PRD-22 floss - Pack of 2'$$, '%variant of a variant%');
select expect_error($$insert into products (name, pack_size) values ('PRD-22 lone pack', 4)$$, '%products_variant_pack%');
select expect_error($$insert into products (name, variant_of, pack_size, variant_label) select 'PRD-22 floss none', id, 0, 'None' from products where name = 'PRD-22 floss'$$, '%pack_size%');
-- a product that has variants can't become someone's variant
select expect_error($$update products set variant_of = (select id from products where name = 'PRD-22 other'), variant_label = 'Pack of 5', pack_size = 5 where name = 'PRD-22 floss'$$, '%can''t move to another parent%');

-- PUR-15 AC1: a box in transit with no tracking number raises a to-do; entering one clears it
reset role; select test_as(null);
insert into shipments (period_month, company_code, box_no, destination, created_on) values ('2026-11-01', 'CMR', 'PUR15', 'home', current_date);
select expect((select count(*) = 1 from flags where rule = 'missing_tracking' and status = 'open'
                and entity_id = (select id from shipments where box_no = 'PUR15')), 'PUR-15 AC1: no tracking number is flagged');
select expect((select creates_case from case_rules where rule = 'missing_tracking'), 'PUR-15 AC1: it is a to-do on Issues');
update shipments set tracking_no = 'AB123456785GB' where box_no = 'PUR15';
select expect((select status = 'resolved' from flags where rule = 'missing_tracking' and entity_id = (select id from shipments where box_no = 'PUR15')),
              'PUR-15 AC1: entering the tracking number clears it');
-- a received box isn't flagged
update shipments set tracking_no = null, status = 'received' where box_no = 'PUR15';
select expect((select status = 'resolved' from flags where rule = 'missing_tracking' and entity_id = (select id from shipments where box_no = 'PUR15')),
              'PUR-15: only boxes in transit');
