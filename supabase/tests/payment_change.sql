-- PAY-10 change a payment and the boxes it pays; PAY-11 how a box was paid (22 Dec 2026). Runs after categories_variants.sql.
reset role; select test_as(null);
set role authenticated;

-- Clayton's case: three boxes (₹67,922 + ₹61,215 + ₹70,371) paid by one Wise transfer of ₹1,99,508,
-- first recorded as ₹67,922 against the first box only
select test_as(tanvi());
insert into products (name) values ('PAY-10 one'), ('PAY-10 two'), ('PAY-10 three');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-10-01', p.id, 'GOE', v.id, 1, x.price, 0, 'P10-' || x.n, '2027-10-01'
  from vendors v, (values ('PAY-10 one', 67922, 1), ('PAY-10 two', 61215, 2), ('PAY-10 three', 70371, 3)) x(product, price, n)
  join products p on p.name = x.product
 where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', pl.id, 'qty', 1)) from purchase_lines pl join products p on p.id = pl.product_id where p.name = 'PAY-10 ' || b.w),
                  null, jsonb_build_object('company_code', 'GOE', 'box_no', 'P10-' || b.w, 'created_on', '2027-10-0' || b.d, 'weight_kg', '10'))
  from (values ('one', 2), ('two', 3), ('three', 4)) b(w, d);

select test_as(clayton());
select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'GOE', 'currency', 'INR',
  'period_month', '2027-10-01', 'amount', 67922, 'amount_gbp', 600, 'paid_on', '2027-10-05', 'method', 'Wise', 'reference', 'P10-WISE',
  'items', jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'P10-one')))));
select id as pay from payments where reference = 'P10-WISE' \gset

-- PAY-10 AC1: change the amount, the £ and the boxes: all three are then paid by the one payment
select expect(update_payment(:pay, jsonb_build_object('amount', 199508, 'amount_gbp', 1760, 'paid_on', '2027-10-05', 'method', 'Wise',
  'reference', 'P10-WISE-123', 'items', (select jsonb_agg(jsonb_build_object('shipment_id', id)) from shipments where box_no like 'P10-%')))
  = 199508, 'PAY-10 AC1: all of it is matched');
select expect((select bool_and(pay_status = 'paid') and count(*) = 3 from v_box_payments where shipment_id in (select id from shipments where box_no like 'P10-%')),
              'PAY-10 AC1: the three boxes are paid');
select expect((select amount = 199508 and amount_gbp = 1760 and reference = 'P10-WISE-123' from payments where id = :pay), 'PAY-10 AC1: the payment itself is changed');
select expect((select paid_for = 'Box P10-one, Box P10-three, Box P10-two' and linked = 199508 from v_payment_paid_for where payment_id = :pay),
              'PAY-10 AC1: Reconciliation says it paid all three');
select expect((select count(*) = 1 from payments where reference like 'P10-WISE%'), 'PAY-10 AC1: still one payment, not a second one');

-- PAY-10 AC2: untick a box: it is unpaid again and the money not matched
select update_payment(:pay, jsonb_build_object('amount', 199508, 'paid_on', '2027-10-05', 'method', 'Wise', 'reference', 'P10-WISE-123',
  'items', (select jsonb_agg(jsonb_build_object('shipment_id', id)) from shipments where box_no in ('P10-one', 'P10-two'))));
select expect((select pay_status = 'unpaid' from v_box_payments where shipment_id = (select id from shipments where box_no = 'P10-three'))
          and (select linked = 129137 from v_payment_paid_for where payment_id = :pay), 'PAY-10 AC2: the unticked box is unpaid again; ₹70,371 not matched');
-- a payment can't take more than it is: a smaller amount pays the oldest boxes first
select update_payment(:pay, jsonb_build_object('amount', 100000, 'paid_on', '2027-10-05', 'method', 'Wise',
  'items', (select jsonb_agg(jsonb_build_object('shipment_id', id)) from shipments where box_no like 'P10-%')));
select expect((select pay_status = 'paid' from v_box_payments where shipment_id = (select id from shipments where box_no = 'P10-one'))
          and (select pay_status = 'part' and paid = 32078 from v_box_payments where shipment_id = (select id from shipments where box_no = 'P10-two')),
              'PAY-10 AC2: oldest box first, up to the amount');
-- refused: not an admin, no amount, a method not on the list
select expect_error(format($$select update_payment(%s, '{"amount": 0}')$$, :pay), '%Enter the amount paid%');
select expect_error(format($$select update_payment(%s, '{"amount": 5, "method": "Barter"}')$$, :pay), '%Choose how it was paid%');
select test_as(tanvi());
select expect_error(format($$select update_payment(%s, '{"amount": 5}')$$, :pay), '%Only an admin%');
select test_as(clayton());
-- every change is in the Audit log
select expect((select count(*) >= 3 from audit_log where table_name = 'payments' and row_key = :pay::text and action = 'UPDATE'), 'PAY-10 AC3: changes are in the Audit log');

-- PAY-11 AC1: each box shows the payment that paid it: date, how, reference, share, the whole payment and its other boxes
select update_payment(:pay, jsonb_build_object('amount', 199508, 'amount_gbp', 1760, 'paid_on', '2027-10-05', 'method', 'Wise', 'reference', 'P10-WISE-123',
  'items', (select jsonb_agg(jsonb_build_object('shipment_id', id)) from shipments where box_no like 'P10-%')));
select expect((select on_this_box = 61215 and payment_amount = 199508 and method = 'Wise' and reference = 'P10-WISE-123' and paid_on = '2027-10-05'
                      and amount_gbp = 1760 and boxes_paid = 3 and other_boxes = 'Box P10-one, Box P10-three'
                 from v_box_payment_details where shipment_id = (select id from shipments where box_no = 'P10-two')),
              'PAY-11 AC1: box two: ₹61,215 of the ₹1,99,508 Wise payment P10-WISE-123, which also paid boxes one and three');
select test_as(tanvi());
select expect((select count(*) = 0 from v_box_payment_details), 'PAY-11: hidden from the India team (no money)');

-- PAY-12 AC3: every box of the payment can be listed by its name, with what it paid on each (the whole payment adds up)
select test_as(clayton());
select expect((select string_agg(box_label, ', ' order by box_sent_on, shipment_id) = 'Box P10-one, Box P10-two, Box P10-three'
                      and sum(on_this_box) = 199508 and bool_and(box_sent_on is not null)
                 from v_box_payment_details where payment_id = :pay),
              'PAY-12 AC3: the payment lists its three boxes by name, adding up to ₹1,99,508');
