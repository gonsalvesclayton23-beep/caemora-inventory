-- PRD-16, PRD-17, SHP-10, SHP-11, PUR-10 (12 Dec 2026). Runs after catalogue_sheet.sql: the last test, it clears purchase history.
set role authenticated;
select test_as(tanvi());
select expect((select agreed_unit_price = 80 and agreed_price_currency = 'INR' and agreed_courier_per_unit = 55 and agreed_courier_currency = 'INR'
                 from products where cae_code = 'CAE-90001'), 'PRD-16 AC1: the sheet''s cost and courier per unit are the product''s agreed figures');

-- PRD-16 AC4: a purchase above the agreed price is flagged
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date, increase_reason)
select '2027-12-01', p.id, 'GOE', v.id, 10, 95, 55, 'PA-1', '2027-12-01', 'test' from products p, vendors v where p.cae_code = 'CAE-90001' and v.name = 'Peace Enterprises';
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-12-01', p.id, 'GOE', v.id, 10, 80, 55, 'PA-2', '2027-12-01' from products p, vendors v where p.cae_code = 'CAE-90001' and v.name = 'Peace Enterprises';
reset role; select test_as(null);
select expect((select count(*) = 1 from flags f join purchase_lines l on l.id = f.entity_id and f.entity_type = 'purchase_lines'
                where f.rule = 'price_above_agreed' and f.status <> 'resolved' and l.invoice_no = 'PA-1'),
              'PRD-16 AC4: ₹95 against an agreed ₹80 is flagged "Price above agreed cost"');
select expect(not exists (select 1 from flags f join purchase_lines l on l.id = f.entity_id and f.entity_type = 'purchase_lines'
                where f.rule = 'price_above_agreed' and l.invoice_no = 'PA-2'), 'PRD-16 AC4: the agreed price itself is not flagged');
select expect((select creates_case from case_rules where rule = 'price_above_agreed'), 'PRD-16 AC4: it becomes a to-do');

-- PRD-17: other platforms' SKUs
set role authenticated;
select test_as(tanvi());
insert into product_skus (product_id, platform, sku) select id, 'eBay', 'EB-CELLO-10' from products where cae_code = 'CAE-90001';
insert into product_skus (product_id, platform, sku) select id, 'Etsy', 'ET-CELLO' from products where cae_code = 'CAE-90001';
select expect((select count(*) = 2 from product_skus s join products p on p.id = s.product_id where p.cae_code = 'CAE-90001'), 'PRD-17 AC1: eBay and Etsy SKUs saved on the product');
select expect_error($$insert into product_skus (product_id, platform, sku) select id, 'eBay', 'EB-2' from products where cae_code = 'CAE-90001'$$, '%duplicate%');

-- SHP-10: a box name once a month across all companies
insert into shipments (period_month, company_code, channel, box_no, created_on) values ('2027-12-01', 'GOE', 'FBA', '7', '2027-12-02');
select expect_error($$insert into shipments (period_month, company_code, channel, box_no, created_on) values ('2027-12-01', 'CMR', 'FBA', ' 7 ', '2027-12-03')$$,
                    '%Box 7 already exists for Dec 2027%');
insert into shipments (period_month, company_code, channel, box_no, created_on) values ('2028-01-01', 'CMR', 'FBA', '7', '2028-01-03');
select expect((select count(*) = 2 from shipments where box_no = '7'), 'SHP-10 AC1: refused in the same month (any company), allowed the next month');

-- SHP-11: Closed
select test_as(clayton());
update shipments set status = 'closed' where box_no = '7' and period_month = '2027-12-01';
select expect((select status::text = 'closed' from shipments where box_no = '7' and period_month = '2027-12-01'), 'SHP-11 AC1: a box can be Closed');
select expect(position('''closed''' in pg_get_functiondef('sync_item_stock(bigint)'::regprocedure)) > 0, 'SHP-11 AC1: a closed Home box still counts as received stock');

-- PUR-10: clearing purchase history
select expect_error($$select clear_purchase_history()$$, '%permission denied%');
reset role; select test_as(null);
select clear_purchase_history();
select expect((select count(*) from purchase_lines) = 0 and (select count(*) from shipments) = 0 and (select count(*) from payments) = 0
          and (select count(*) from credit_notes) = 0 and (select count(*) from shipment_items) = 0,
              'PUR-10 AC1: purchases, boxes, payments and credit notes are gone');
select expect((select count(*) > 0 from products where active) and (select count(*) > 0 from margin_products), 'PUR-10 AC1: the catalogue and margins stay');
select expect(not exists (select 1 from cases where entity_type in ('purchase_lines', 'shipments', 'payments')), 'PUR-10 AC1: their to-dos are gone');
select expect(exists (select 1 from audit_log where reason = 'PUR-10: all purchase history cleared'), 'PUR-10 AC1: written in the audit log');
-- and new entries work again with the guards back on
set role authenticated; select test_as(tanvi());
insert into shipments (period_month, company_code, channel, box_no, created_on) values ('2027-12-01', 'GOE', 'FBA', '1', '2027-12-02');
select expect_error($$insert into shipments (period_month, company_code, channel, box_no, created_on) values ('2027-12-01', 'ARC', 'FBA', '1', '2027-12-02')$$, '%already exists%');

-- INV-09: Inventory reads the CAE ID (and parent) of each product, on the stock list and the reorder list
select expect((select cae_code = 'CAE-90001' and parent_name = 'Cello Pen' from v_inventory where name = 'Cello-Gripper 0.5mm - Black -X10'),
              'INV-09 AC1: the inventory list carries each product''s CAE ID and parent');
select expect(exists (select 1 from information_schema.columns where table_name = 'v_reorder_list' and column_name = 'cae_code'), 'INV-09 AC1: so does the reorder list');
