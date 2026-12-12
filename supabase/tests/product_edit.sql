-- PRD-19: a product's page edits its details, listings and other SKUs under the existing rules. Runs after cases.sql (tanvi = data entry).
reset role;
insert into products (name) values ('PRD-19 pen'), ('PRD-19 other');
insert into listings (product_id, company_code, channel, fnsku, asin) select id, 'CMR', 'FBA', 'X0PRD19A01', 'B0PRD19A01' from products where name = 'PRD-19 pen';
insert into listings (product_id, company_code, channel, fnsku, asin) select id, 'CMR', 'FBA', 'X0PRD19B01', 'B0PRD19B01' from products where name = 'PRD-19 other';
insert into product_skus (product_id, platform, sku) select id, 'eBay', 'EB-1' from products where name = 'PRD-19 pen';
set role authenticated;

-- AC2/AC3: data entry renames the product and changes its listing's ASIN
select test_as(tanvi());
update products set name = 'PRD-19 pen 0.5mm', parent_name = 'Pens' where name = 'PRD-19 pen';
update listings set asin = 'B0PRD19A02', sku = 'PEN-05' where fnsku = 'X0PRD19A01';
select expect((select p.name = 'PRD-19 pen 0.5mm' and l.asin = 'B0PRD19A02' and l.sku = 'PEN-05' from products p join listings l on l.product_id = p.id
                where l.fnsku = 'X0PRD19A01'), 'PRD-19 AC2/AC3: staff edit the name and a listing');
-- a name, FNSKU or ASIN already on another product is refused
select expect_error($$update products set name = 'prd-19 other' where name = 'PRD-19 pen 0.5mm'$$, '%Already created%');
select expect_error($$update listings set asin = 'B0PRD19B01' where fnsku = 'X0PRD19A01'$$, '%Already created%');
-- AC3: a listing is added
insert into listings (product_id, company_code, channel, sku) select id, 'ARC', 'EBAY', 'ARC-PEN' from products where name = 'PRD-19 pen 0.5mm';
-- AC4: data entry adds another SKU but can't change or remove one, nor remove a listing
insert into product_skus (product_id, platform, sku) select id, 'Etsy', 'ET-1' from products where name = 'PRD-19 pen 0.5mm';
update product_skus set sku = 'EB-2' where sku = 'EB-1';
delete from listings where sku = 'ARC-PEN';
select expect((select count(*) = 2 from product_skus where sku in ('EB-1', 'ET-1')) and (select count(*) = 1 from listings where sku = 'ARC-PEN'),
              'PRD-19 AC4: staff add; only an admin changes or removes');
-- an admin can
select test_as(clayton());
update product_skus set sku = 'EB-2' where sku = 'EB-1';
delete from product_skus where sku = 'ET-1';
delete from listings where sku = 'ARC-PEN';
select expect((select count(*) = 0 from product_skus where sku in ('EB-1', 'ET-1')) and (select count(*) = 1 from product_skus where sku = 'EB-2')
                and not exists (select 1 from listings where sku = 'ARC-PEN'), 'PRD-19 AC4: an admin changes and removes');
reset role;
