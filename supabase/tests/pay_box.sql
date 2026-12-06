-- PAY-05 pay by box; PAY-06 payment methods (9 Dec 2026). Runs after payfx.sql.
set role authenticated;

-- ================================================================ PAY-06
select test_as(clayton());
select expect((select string_agg(name, ',' order by sort_order, name) like 'Wise,International bank transfer,Credit card,Debit card,Trustly,Bank transfer,%' from payment_methods),
              'PAY-06 AC1: Wise, international transfer, credit and debit card, Trustly and bank transfer to start with');
insert into payment_methods (name) values ('Amex card');
select expect((select count(*) = 1 from payment_methods where name = 'Amex card'), 'PAY-06 AC2: an admin adds a method');
select expect_error($$insert into payment_methods (name) values (' wise ')$$, '%payment_methods_name_key%');
select test_as(tanvi());
select expect_error($$insert into payment_methods (name) values ('Cash')$$, '%row-level security%');

-- ================================================================ PAY-05: two boxes and a product not boxed yet
select test_as(tanvi());
insert into products (name) values ('Box Prod A'), ('Box Prod B'), ('Box Prod C');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-09-01', p.id, 'CMR', v.id, x.qty, 900, 100, x.inv, '2027-09-01'
  from vendors v, (values ('Box Prod A', 100, 'PB-1'), ('Box Prod B', 200, 'PB-1'), ('Box Prod C', 40, 'PB-2')) x(product, qty, inv)
  join products p on p.name = x.product
 where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', pl.id, 'qty', 100)) from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'Box Prod A'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'BX1', 'created_on', '2027-09-02', 'weight_kg', '22'));
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', pl.id, 'qty', 200)) from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'Box Prod B'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'BX2', 'created_on', '2027-09-03', 'weight_kg', '23'));
select expect((select count(*) = 0 from v_payable_portions), 'PAY-05: hidden from the India team');

select test_as(clayton());
-- PAY-05 AC1: each box's share: goods, courier and total, per product; and what is not boxed yet
select expect((select units = 100 and goods = 90000 and courier = 10000 and value = 100000 and box_label = 'Box BX1' and paid = 0
                 from v_payable_portions where product_name = 'Box Prod A'), 'PAY-05 AC1: box 1: goods ₹90,000 + courier ₹10,000 = ₹1,00,000');
select expect((select value = 200000 and box_label = 'Box BX2' from v_payable_portions where product_name = 'Box Prod B'), 'PAY-05 AC1: box 2: ₹2,00,000');
select expect((select shipment_id is null and value = 40000 from v_payable_portions where product_name = 'Box Prod C'), 'PAY-05 AC1: not boxed yet: ₹40,000');

-- PAY-05 AC2: pay box 1 only
select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'CMR', 'currency', 'INR',
  'period_month', '2027-09-01', 'kind', 'opening', 'amount', 100000, 'amount_gbp', 800, 'paid_on', '2027-09-04', 'method', 'Wise', 'reference', 'PB-W1',
  'items', jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'BX1')))));
select expect((select pay_status = 'paid' and value = 100000 and goods = 90000 and courier = 10000 from v_box_payments where shipment_id = (select id from shipments where box_no = 'BX1'))
          and (select pay_status = 'unpaid' from v_box_payments where shipment_id = (select id from shipments where box_no = 'BX2')),
              'PAY-05 AC2/AC3: box 1 paid, box 2 still unpaid');
select expect((select pay_status = 'part' and paid = 100000 and total = 300000 from v_supplier_invoices where invoice_key = 'PB-1'), 'PAY-05: the invoice shows part paid');
select expect((select paid_for = 'Box BX1' and linked = 100000 from v_payment_paid_for where payment_id = (select id from payments where reference = 'PB-W1')),
              'PAY-05 AC4: the payment says what it paid for');
-- both: box 2 and the unboxed product, oldest first (box: date sent; unboxed: invoice date); less than both
select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'CMR', 'currency', 'INR',
  'period_month', '2027-09-01', 'kind', 'other', 'amount', 150000, 'paid_on', '2027-09-10', 'method', 'International bank transfer', 'reference', 'PB-W2',
  'items', jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'BX2')),
                             jsonb_build_object('line_id', (select pl.id from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'Box Prod C')))));
select expect((select paid = 40000 and left_to_pay = 0 from v_payable_portions where product_name = 'Box Prod C')
          and (select pay_status = 'part' and paid = 110000 and left_to_pay = 90000 from v_box_payments where shipment_id = (select id from shipments where box_no = 'BX2')),
              'PAY-05 AC2: oldest first (the unboxed product was bought 1 Sep, box 2 sent 3 Sep): product paid, box 2 part paid');
-- a method not on the list is refused
select expect_error($$select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'CMR',
  'period_month', '2027-09-01', 'amount', 10, 'method', 'Barter'))$$, '%Choose how it was paid%');
-- a box deleted later: what was paid on it stays paid, against its products (now unboxed)
select test_as(boss());
select request_shipment_deletion((select id from shipments where box_no = 'BX1'), 'Test: box deleted after payment');
select expect((select paid = 100000 and shipment_id is null from v_payable_portions where product_name = 'Box Prod A'), 'PAY-05: a deleted box''s payment stays with its products');

reset role;
