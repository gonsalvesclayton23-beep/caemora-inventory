-- MRG-28: editing a margin line saves its name, ASIN and FNSKU (they were silently dropped). Runs after margins.sql and cases.sql.
reset role;
insert into products (name) values ('MRG-28 test soap');
set role authenticated;
select test_as(clayton());
select save_margin_product(jsonb_build_object('name', 'MRG-28 test soap', 'product_id', (select id from products where name = 'MRG-28 test soap'),
  'asin', null, 'fnsku', null, 'product_cost', 50, 'courier_cost', 10, 'fx_rate', 110, 'platforms', '[]'::jsonb));
select save_margin_product(jsonb_build_object('id', (select id from margin_products where name = 'MRG-28 test soap'),
  'name', 'MRG-28 test soap 100g', 'asin', 'B0TEST0001', 'fnsku', 'X00TEST001', 'owner', 'Tanvi', 'notes', 'checked',
  'product_cost', 50, 'courier_cost', 10, 'fx_rate', 110, 'platforms', '[]'::jsonb));
select expect((select name = 'MRG-28 test soap 100g' and asin = 'B0TEST0001' and fnsku = 'X00TEST001' and owner = 'Tanvi'
                 and product_id = (select id from products where name = 'MRG-28 test soap')
                 from margin_products where notes = 'checked'), 'MRG-28 AC1: an edited line keeps its new name, ASIN and FNSKU (and still its product)');
-- clearing them saves too
select save_margin_product(jsonb_build_object('id', (select id from margin_products where notes = 'checked'),
  'name', 'MRG-28 test soap 100g', 'asin', null, 'fnsku', null, 'notes', 'checked', 'product_cost', 50, 'courier_cost', 10, 'fx_rate', 110, 'platforms', '[]'::jsonb));
select expect((select asin is null and fnsku is null from margin_products where notes = 'checked'), 'MRG-28 AC1: a cleared ASIN/FNSKU is cleared');
reset role;
