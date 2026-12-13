-- PRD-23..PRD-26 categories and parent / variant CAE IDs. Runs after price_lock.sql.
reset role; select test_as(null);
set role authenticated;
-- PRD-23 AC1: the 41 categories; PRD-23 AC3: only the super admin adds one
select test_as(tanvi());
select expect((select count(*) = 41 from product_categories where active), 'PRD-23 AC1: 41 categories');
select expect((select label = 'Electronics' from product_categories order by sort_order limit 1), 'PRD-23 AC1: in the order given');
select expect_error($$insert into product_categories (label) values ('Drones')$$, '%row-level security%');
select test_as('00000000-0000-0000-0000-0000000000b5');   -- Boss, the super admin (roles.sql)
insert into product_categories (label) values ('Drones');
select expect_error($$insert into product_categories (label) values (' drones ')$$, '%product_categories_label_uq%');

-- PRD-24 AC1: a parent gets the next CAE ID; its variants keep it with A, B, C … in the order added (not the pack size)
select test_as(tanvi());
insert into products (name, parent_name, product_category_id) select 'Pilot Pen', 'Pilot', id from product_categories where label = 'Books & Stationery';
select cae_code as pen from products where name = 'Pilot Pen' \gset
insert into products (name, variant_of, variant_label, pack_size) select 'Pilot Pen - Single unit', id, 'Single unit', 1 from products where name = 'Pilot Pen';
insert into products (name, variant_of, variant_label, pack_size) select 'Pilot Pen - Pack of 10', id, 'Pack of 10', 10 from products where name = 'Pilot Pen';
insert into products (name, variant_of, variant_label, pack_size) select 'Pilot Pen - Pack of 2', id, 'Pack of 2', 2 from products where name = 'Pilot Pen';
select expect((select string_agg(cae_code, ',' order by variant_seq) from products where variant_of = (select id from products where name = 'Pilot Pen'))
              = :'pen' || '-A,' || :'pen' || '-B,' || :'pen' || '-C', 'PRD-24 AC1: A, B, C in the order added');
select expect((select cae_code = :'pen' from products where name = 'Pilot Pen'), 'PRD-24 AC2: the parent keeps its ID');
-- PRD-24 AC1: a variant takes its parent's category and parent name, whatever is sent; they follow the parent's changes
insert into products (name, variant_of, variant_label, product_category_id, parent_name)
  select 'Pilot Pen - Blue', p.id, 'Blue', c.id, 'Bic' from products p, product_categories c where p.name = 'Pilot Pen' and c.label = 'Toys & Games';
select expect((select bool_and(product_category_id = (select id from product_categories where label = 'Books & Stationery') and parent_name = 'Pilot')
               from products where variant_of = (select id from products where name = 'Pilot Pen')), 'PRD-24 AC1: variants have the parent''s category and parent');
update products set product_category_id = (select id from product_categories where label = 'Office Products') where name = 'Pilot Pen';
select expect((select bool_and(product_category_id = (select id from product_categories where label = 'Office Products'))
               from products where variant_of = (select id from products where name = 'Pilot Pen')), 'PRD-24 AC1: and follow its changes');

-- PRD-24 AC3: a discontinued or removed variant's letter is never given again; IDs never change; no moving parents
update products set active = false where name = 'Pilot Pen - Pack of 2';
reset role;
delete from products where name = 'Pilot Pen - Blue';
set role authenticated;
select test_as(tanvi());
insert into products (name, variant_of, variant_label, pack_size) select 'Pilot Pen - Pack of 3', id, 'Pack of 3', 3 from products where name = 'Pilot Pen';
select expect((select cae_code = :'pen' || '-E' from products where name = 'Pilot Pen - Pack of 3'), 'PRD-24 AC3: E, not the removed D');
select expect((select cae_code = :'pen' || '-C' and not active from products where name = 'Pilot Pen - Pack of 2'), 'PRD-24 AC3: discontinued keeps C');
select expect_error($$update products set cae_code = 'CAE-99999' where name = 'Pilot Pen - Pack of 3'$$, '%can''t be changed%');
select expect_error($$update products set variant_of = null, variant_label = null, variant_seq = null where name = 'Pilot Pen - Pack of 3'$$, '%can''t%');
insert into products (name) values ('Pilot Pencil');
select expect_error($$update products set variant_of = (select id from products where name = 'Pilot Pen'), variant_label = 'Pencil' where name = 'Pilot Pencil'$$, '%can''t move to another parent%');
-- PRD-24 AC4: no two variants with the same name under one parent, no variant of a variant
select expect_error($$insert into products (name, variant_of, variant_label) select 'dup', id, ' pack of 10 ' from products where name = 'Pilot Pen'$$, '%already has a variant%');
select expect_error($$insert into products (name, variant_of, variant_label) select 'x', id, 'x' from products where name = 'Pilot Pen - Pack of 3'$$, '%variant of a variant%');
-- after Z comes AA
select expect((select variant_letters(1) = 'A' and variant_letters(26) = 'Z' and variant_letters(27) = 'AA' and variant_letters(53) = 'BA'), 'PRD-24: lettering');

-- PRD-25 AC1: a purchase is of the parent (single unit), never a variant
reset role; select test_as(null);
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_date)
  select '2026-11-01', id, 'CMR', (select min(id) from vendors), 1, 10, 1, '2026-11-20' from products where name = 'Pilot Pen - Pack of 3'$$, '%parent product%');

-- PRD-26 AC3: stock is kept per variant: each variant is its own line in Inventory
select expect((select count(*) = 4 from v_inventory where name = 'Pilot Pen' or name like 'Pilot Pen - %'), 'PRD-26 AC3: the parent and its active variants each have stock');
