-- PUR-21 variants bought directly; PUR-22 price and courier typed on New purchase (a different figure needs a reason and is flagged);
-- PUR-25 a saved quantity can be corrected (also by raising "Sent" on its box). Runs after amazon_inbound.sql.
reset role; select test_as(null);
insert into periods (month) values ('2028-05-01') on conflict do nothing;
insert into products (name, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency)
  values ('PUR21 Toothbrush', 80, 'INR', 10, 'INR');
insert into products (name, variant_of, variant_label, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency)
  select 'PUR21 Toothbrush - Blue', id, 'Blue', 85, 'INR', 10, 'INR' from products where name = 'PUR21 Toothbrush';
-- the checks apply to purchases entered from now on (the older test files run with them off)
update settings set value = to_jsonb(now() - interval '1 minute') where key = 'catalogue_reason_from';

set role authenticated; select test_as(tanvi());

-- PUR-21 AC2: a variant is bought directly (the database no longer asks for the parent)
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 10, 85, 10, 'INR', '2028-05-02', 'PUR21-A'
    from products where name = 'PUR21 Toothbrush - Blue';
select expect((select count(*) = 1 from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'PUR21 Toothbrush - Blue'),
              'PUR-21 AC2: a purchase line of a variant is saved');
-- PUR-22 AC1: the catalogue figures need no reason and raise no flag
select expect((select count(*) = 0 from flags f join purchase_lines pl on pl.id = f.entity_id
                where f.entity_type = 'purchase_lines' and f.rule = 'not_as_agreed' and pl.invoice_no = 'PUR21-A'),
              'PUR-22 AC1: the agreed figures are not flagged');

-- PUR-22 AC2: a different price or courier needs a reason
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 5, 90, 10, 'INR', '2028-05-02', 'PUR22-A'
    from products where name = 'PUR21 Toothbrush'$$, '%not as agreed in the Products catalogue: give a reason%');
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 5, 80, 12, 'INR', '2028-05-02', 'PUR22-A'
    from products where name = 'PUR21 Toothbrush'$$, '%not as agreed in the Products catalogue%');
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no, catalogue_reason)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 5, 1, 0.2, 'GBP', '2028-05-02', 'PUR22-A', '   '
    from products where name = 'PUR21 Toothbrush'$$, '%not as agreed in the Products catalogue%');

-- PUR-22 AC3: with a reason it saves, keeps the reason and raises the Not as agreed flag
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no, catalogue_reason)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 5, 90, 12, 'INR', '2028-05-02', 'PUR22-A', 'Supplier raised the price in May'
    from products where name = 'PUR21 Toothbrush';
select expect((select catalogue_reason = 'Supplier raised the price in May' from purchase_lines where invoice_no = 'PUR22-A'), 'PUR-22 AC3: the reason is kept on the line');
select expect((select f.severity = 'warning' and f.status = 'open'
                  and f.message = 'PUR21 Toothbrush: ₹90.00 + ₹12.00 courier per unit is not as agreed in the Products catalogue (₹80.00 + ₹10.00). Reason: Supplier raised the price in May'
                 from flags f join purchase_lines pl on pl.id = f.entity_id
                where f.entity_type = 'purchase_lines' and f.rule = 'not_as_agreed' and pl.invoice_no = 'PUR22-A'),
              'PUR-22 AC3: the line is flagged Not as agreed, with the figures and the reason');
-- the reason can't be emptied while the figures still differ
select expect_error($$update purchase_lines set catalogue_reason = '' where invoice_no = 'PUR22-A'$$, '%give a reason%');
-- a purchase in another currency than the catalogue's needs a reason too
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date, invoice_no, catalogue_reason)
  select '2028-05-01', id, 'CMR', (select id from vendors where name = 'Peace Enterprises'), 5, 1, 0.2, 'GBP', '2028-05-02', 'PUR22-B', 'Bought in the UK this time'
    from products where name = 'PUR21 Toothbrush';
select expect((select f.message like '%(agreed in ₹ only)%' from flags f join purchase_lines pl on pl.id = f.entity_id
                where f.rule = 'not_as_agreed' and pl.invoice_no = 'PUR22-B'), 'PUR-22 AC2: another currency than the catalogue''s is not as agreed');
-- PUR-19 is kept: a saved line's price still can't be changed
select expect_error($$update purchase_lines set unit_price = 95 where invoice_no = 'PUR22-A'$$, '%Products catalogue%');

-- PUR-25 AC1: a saved quantity is corrected on the line (10 → 15), and its box follows
reset role; select test_as(null);
insert into shipments (period_month, company_code, channel, amazon_shipment_id, created_on, destination, tracking_no)
  values ('2028-05-01', 'CMR', 'FBA', 'FBA15PUR25AA', '2028-05-03', 'amazon', 'TRK-PUR25');
set role authenticated; select test_as(tanvi());
update purchase_lines set shipment_id = (select id from shipments where amazon_shipment_id = 'FBA15PUR25AA') where invoice_no = 'PUR21-A';
select expect((select si.qty = 10 from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id where pl.invoice_no = 'PUR21-A'), 'PUR-25: the line is in the box');
update purchase_lines set qty = 15 where invoice_no = 'PUR21-A';
select expect((select pl.qty = 15 and si.qty = 15 from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id where pl.invoice_no = 'PUR21-A'),
              'PUR-25 AC1: the quantity is corrected and the box follows');

-- PUR-25 AC2: raising "Sent" on the box (15 → 18) raises the purchase line too, when the line is all in that box
update shipment_items set qty = 18 where purchase_line_id = (select id from purchase_lines where invoice_no = 'PUR21-A');
select expect((select pl.qty = 18 and si.qty = 18 from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id where pl.invoice_no = 'PUR21-A'),
              'PUR-25 AC2: raising Sent on the box raises the purchase');
-- lowering Sent still leaves the rest of the line out of a box (PUR-06), and a line split across boxes is not raised from one box
update shipment_items set qty = 12 where purchase_line_id = (select id from purchase_lines where invoice_no = 'PUR21-A');
select expect((select pl.qty = 18 and si.qty = 12 from shipment_items si join purchase_lines pl on pl.id = si.purchase_line_id where pl.invoice_no = 'PUR21-A'),
              'PUR-25 AC2: lowering Sent leaves the line as bought');
select expect_error($$update shipment_items set qty = 25 where purchase_line_id = (select id from purchase_lines where invoice_no = 'PUR21-A')$$, '%left to put in a box%');

reset role; select test_as(null);
update settings set value = '"2100-01-01T00:00:00Z"' where key = 'catalogue_reason_from';
