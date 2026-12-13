-- PUR-19 price and courier locked on a purchase line; INV-13 the time of the last count. Runs last.
reset role; select test_as(null);
insert into products (name, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency)
  values ('PUR-19 brush', 80, 'INR', 10, 'INR');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, currency, invoice_date)
  select '2026-11-01', id, 'CMR', (select min(id) from vendors), 5, 80, 10, 'INR', '2026-11-20' from products where name = 'PUR-19 brush';
set role authenticated;
-- AC1: nobody changes them on a saved line, not even the super admin
select test_as(tanvi());
select expect_error($$update purchase_lines set unit_price = 90 where product_id = (select id from products where name = 'PUR-19 brush')$$, '%Products catalogue%');
select test_as(clayton());
select expect_error($$update purchase_lines set courier_per_unit = 12 where product_id = (select id from products where name = 'PUR-19 brush')$$, '%Products catalogue%');
select expect_error($$update purchase_lines set currency = 'GBP' where product_id = (select id from products where name = 'PUR-19 brush')$$, '%Products catalogue%');
-- the rest of the line can still be corrected
update purchase_lines set qty = 6 where product_id = (select id from products where name = 'PUR-19 brush');
select expect((select qty = 6 and unit_price = 80 from purchase_lines where product_id = (select id from products where name = 'PUR-19 brush')), 'PUR-19 AC1: other fields still change');

-- INV-13 AC2: the last count has its time and who
insert into products (name) values ('INV-13 floss');
select save_stock_count(current_date, jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'INV-13 floss'), 'qty', 175)));
select expect((select counted_at > now() - interval '1 minute' and counted_by_name = 'Clayton' and counted = 175 from v_inventory where name = 'INV-13 floss'),
              'INV-13 AC2: when (date and time) and who counted last');
