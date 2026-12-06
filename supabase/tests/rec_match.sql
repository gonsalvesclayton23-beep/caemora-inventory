-- REC-11: payments matched to the month's boxes (11 Dec 2026). Runs after pay_box.sql.
set role authenticated;
select test_as(tanvi());
insert into products (name) values ('Rec Prod 1'), ('Rec Prod 3');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-10-01', p.id, 'CMR', v.id, x.qty, x.price, x.courier, 'RC-1', '2027-10-01'
  from vendors v, (values ('Rec Prod 1', 100, 380, 93.75), ('Rec Prod 3', 100, 92, 81)) x(product, qty, price, courier)
  join products p on p.name = x.product
 where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', pl.id, 'qty', 100)) from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'Rec Prod 1'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'RC1', 'created_on', '2027-10-02', 'weight_kg', '20'));
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', pl.id, 'qty', 100)) from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'Rec Prod 3'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'RC3', 'created_on', '2027-10-06', 'weight_kg', '20'));

select test_as(clayton());
-- a payment added on Reconciliation: ₹50,000 against boxes of ₹47,375 and ₹17,300
insert into payments (period_month, company_code, vendor_id, kind, amount, currency, paid_on, method, reference)
values ('2027-10-01', 'CMR', (select id from vendors where name = 'Peace Enterprises'), 'opening', 50000, 'INR', '2027-10-07', 'Wise', 'RC-W1');
select expect((select link_payment((select id from payments where reference = 'RC-W1')) = 50000), 'REC-11 AC2: the payment is matched to the month''s boxes');
select expect((select pay_status = 'paid' from v_box_payments where shipment_id = (select id from shipments where box_no = 'RC1'))
          and (select pay_status = 'part' and left_to_pay = 14675 from v_box_payments where shipment_id = (select id from shipments where box_no = 'RC3')),
              'REC-11 AC2: oldest box first: box 1 paid, box 3 has ₹14,675 left to pay');
-- a second payment larger than what is left: the rest is not matched to a box
insert into payments (period_month, company_code, vendor_id, kind, amount, currency, paid_on, method, reference)
values ('2027-10-01', 'CMR', (select id from vendors where name = 'Peace Enterprises'), 'closing', 20000, 'INR', '2027-10-20', 'Wise', 'RC-W2');
select expect((select link_payment((select id from payments where reference = 'RC-W2')) = 14675), 'REC-11 AC3: only what is left on the boxes is matched');
select expect((select pay_status = 'paid' from v_box_payments where shipment_id = (select id from shipments where box_no = 'RC3')), 'REC-11 AC3: box 3 now paid');
select expect((select linked = 14675 from v_payment_paid_for where payment_id = (select id from payments where reference = 'RC-W2')), 'REC-11 AC3: ₹5,325 stays not matched');
-- matching again changes nothing
select expect((select link_payment((select id from payments where reference = 'RC-W2')) = 0), 'REC-11: matching twice adds nothing');
select test_as(tanvi());
select expect_error($$select link_payment(1)$$, '%Only an admin%');
reset role;
