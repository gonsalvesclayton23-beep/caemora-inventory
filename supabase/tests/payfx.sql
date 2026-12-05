-- PRD-12 price changes need the super admin; PAY-01..04 payments linked to invoices; FX-01 rate drop (8 Dec 2026). Runs last.
set role authenticated;

-- ================================================================ PRD-12
select test_as(clayton());
insert into products (name) values ('Pay Rate Product');
-- PRD-12 AC1: a first agreed rate needs no approval
update products set agreed_courier_per_unit = 100, agreed_courier_currency = 'INR', agreed_courier_from = '2027-01-01' where name = 'Pay Rate Product';
select expect((select agreed_courier_per_unit = 100 from products where name = 'Pay Rate Product'), 'PRD-12 AC1: a first rate is set straight away');
-- PRD-12 AC1: changing it is held; the old rate stays; a to-do for the super admin
update products set agreed_courier_per_unit = 110 where name = 'Pay Rate Product';
select expect((select agreed_courier_per_unit = 100 from products where name = 'Pay Rate Product'), 'PRD-12 AC1: the old rate stays until approved');
select expect((select status = 'pending' and summary = 'Agreed courier 100 → 110' and requested_by_name = 'Clayton'
                 from v_price_change_requests where kind = 'rate_card' and label = 'Pay Rate Product'), 'PRD-12 AC1: the change waits, with what it is');
select expect((select assigned_to = boss() and rule = 'price_change' and status = 'open' and title like 'Approve a rate card change for Pay Rate Product: Agreed courier 100 → 110%'
                 from cases where id = (select case_id from price_change_requests where label = 'Pay Rate Product' and status = 'pending')), 'PRD-12 AC1: a to-do for the super admin');
-- a newer change replaces the one waiting
update products set agreed_courier_per_unit = 115 where name = 'Pay Rate Product';
select expect((select count(*) = 1 from price_change_requests where label = 'Pay Rate Product' and status = 'pending')
          and (select count(*) = 1 from price_change_requests where label = 'Pay Rate Product' and status = 'superseded'), 'PRD-12 AC1: a newer change replaces the waiting one');
-- PRD-12 AC3: only the super admin decides
select expect_error($$select decide_price_change((select id from price_change_requests where label = 'Pay Rate Product' and status = 'pending'), true)$$, '%Only the super admin%');
select test_as(boss());
select decide_price_change((select id from price_change_requests where label = 'Pay Rate Product' and status = 'pending'), true, 'Krystal rate card');
select expect((select agreed_courier_per_unit = 115 from products where name = 'Pay Rate Product')
          and (select status = 'approved' and decided_by = boss() from price_change_requests where label = 'Pay Rate Product' and (new_values ->> 'agreed_courier_per_unit')::numeric = 115)
          and (select status = 'resolved' from cases where id = (select case_id from price_change_requests where label = 'Pay Rate Product' and status = 'approved')),
              'PRD-12 AC3: approved: the new rate applies and the to-do closes');
-- PRD-12 AC4: the super admin's own change applies straight away
update products set agreed_courier_per_unit = 120 where name = 'Pay Rate Product';
select expect((select agreed_courier_per_unit = 120 from products where name = 'Pay Rate Product')
          and (select count(*) = 0 from price_change_requests where label = 'Pay Rate Product' and status = 'pending'), 'PRD-12 AC4: the super admin changes it directly');

-- PRD-12 AC2: a margin line's product or courier cost change is held too; rejected: nothing changes
select test_as(clayton());
insert into products (name) values ('Pay Margin Product');
select save_margin_product(jsonb_build_object('product_id', (select id from products where name = 'Pay Margin Product'), 'name', 'Pay Margin Product', 'product_cost', 260, 'product_cost_currency', 'INR',
                                              'courier_cost', 105, 'courier_currency', 'INR', 'fx_rate', 128, 'platforms', '[]'::jsonb));
select expect((select product_cost = 260 from margin_products where name = 'Pay Margin Product'), 'PRD-12 AC2: a new margin line needs no approval');
select save_margin_product(jsonb_build_object('id', (select id from margin_products where name = 'Pay Margin Product'), 'name', 'Pay Margin Product',
                                              'product_cost', 270, 'product_cost_currency', 'INR', 'courier_cost', 105, 'courier_currency', 'INR',
                                              'fx_rate', 128, 'notes', 'checked', 'platforms', '[]'::jsonb));
select expect((select product_cost = 260 and notes = 'checked' from margin_products where name = 'Pay Margin Product'), 'PRD-12 AC2: the cost stays; the rest saves');
select expect((select summary = 'Product cost 260 → 270' from price_change_requests where kind = 'margin_cost' and label = 'Pay Margin Product' and status = 'pending'),
              'PRD-12 AC2: the cost change waits for the super admin');
select test_as(boss());
select decide_price_change((select id from price_change_requests where label = 'Pay Margin Product' and status = 'pending'), false, 'Ask Peace why');
select expect((select product_cost = 260 from margin_products where name = 'Pay Margin Product')
          and (select status = 'rejected' and decision_note = 'Ask Peace why' from price_change_requests where label = 'Pay Margin Product'), 'PRD-12 AC3: rejected: the cost stays');
-- PRD-12 AC5: the person who asked can withdraw it
select test_as(clayton());
update margin_products set courier_cost = 99 where name = 'Pay Margin Product';
select withdraw_price_change((select id from price_change_requests where label = 'Pay Margin Product' and status = 'pending'));
select expect((select courier_cost = 105 from margin_products where name = 'Pay Margin Product')
          and (select count(*) = 1 from price_change_requests where label = 'Pay Margin Product' and status = 'withdrawn'), 'PRD-12 AC5: withdrawn');
select expect((select count(*) >= 5 from audit_log where table_name = 'price_change_requests'), 'PRD-12: every request and decision is in the Audit log');

-- ================================================================ PAY-01..04
reset role;
insert into daily_fx_rates (rate_date, inr_per_gbp, eur_inr, eur_gbp) values ('2027-08-02', 128, 107.52, 0.84) on conflict (rate_date) do update set inr_per_gbp = 128;
set role authenticated;
select test_as(tanvi());
insert into products (name) values ('Pay Soap');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date, increase_reason)
select '2027-08-01', p.id, 'CMR', v.id, 20, x.price, x.courier, x.inv, '2027-08-03', x.reason
  from vendors v, (values ('Sup ENO', 270, 100, 'PAY-1', 'Supplier price list Aug'), ('Pay Soap', 50, 10, 'PAY-1', null), ('Pay Soap', 50, 10, 'PAY-2', null)) x(product, price, courier, inv, reason)
  join products p on p.name = x.product
 where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', 20)) from purchase_lines where invoice_no = 'PAY-1'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'PAY1', 'created_on', '2027-08-04', 'weight_kg', '20'));
-- PAY-01 AC3: the India team never sees payments or what is paid
select expect((select count(*) = 0 from v_supplier_invoices), 'PAY-01 AC3: hidden from the India team');
select expect_error($$select record_payment('{"vendor_id": 1, "company_code": "CMR", "amount": 10, "period_month": "2027-08-01"}')$$, '%Only an admin%');
-- a later edit (after entry) by an admin
select test_as(clayton());
update purchase_lines set qty = 24 where invoice_no = 'PAY-2';
reset role;
insert into daily_fx_rates (rate_date, inr_per_gbp, eur_inr, eur_gbp) values ('2027-08-20', 120, 100.8, 0.84) on conflict (rate_date) do update set inr_per_gbp = 120;
set role authenticated;
select test_as(clayton());

-- PAY-01 AC1: each invoice with total, paid, left; PAY-04 AC1: £ at the rate it was entered on and at today's
select expect((select total = 20 * 370 + 20 * 60 and units = 40 and lines = 2 and pay_status = 'unpaid' and left_to_pay = total and not before_linking
                      and rate_at_entry = 128 and rate_today = 120 and gbp_today = round(8600 / 120.0, 2) and round(gbp_at_entry, 2) = round(8600 / 128.0, 2)
                      and boxes = 'Box PAY1'
                 from v_supplier_invoices where invoice_key = 'PAY-1'), 'PAY-01 AC1 / PAY-04 AC1: invoice totals, unpaid, and its cost in £ then and now');
-- PAY-03 AC1: up (red) and down (green) against the last purchase, edits after entry, box checks
select expect((select prev_price = 260 and unit_price = 270 and prev_courier = 110 and courier_per_unit = 100 and increase_reason = 'Supplier price list Aug'
                      and boxes_without_courier_invoice = 1
                 from v_invoice_line_checks where invoice_key = 'PAY-1' and product_name = 'Sup ENO'), 'PAY-03 AC1: price up, courier down, against the last purchase; no courier invoice');
select expect((select edits = 1 and last_edit ->> 'by' = 'Clayton' and last_edit -> 'qty' = '[20, 24]'::jsonb
                 from v_invoice_line_checks where invoice_key = 'PAY-2'), 'PAY-03 AC2: an edit after entry, with who and before → after');
select expect((select count(*) filter (where prev_price = 50) = 1 and count(*) filter (where prev_price is null) = 1 from v_invoice_line_checks where product_name = 'Pay Soap'),
              'PAY-03 AC1: compared with the line before it (the first has nothing to compare with)');

-- PAY-02 AC1: an opening payment for the shipment's invoices: linked oldest first; AC2: a closing payment pays the rest
select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'CMR', 'currency', 'INR',
  'period_month', '2027-08-01', 'kind', 'opening', 'amount', 9000, 'amount_gbp', 75, 'paid_on', '2027-08-05', 'method', 'Wise', 'reference', 'PAYW1',
  'invoices', '["PAY-2", "PAY-1"]'::jsonb, 'warnings_seen', '[{"tone": "red", "text": "Sup ENO price up from ₹260 to ₹270"}]'::jsonb));
select expect((select pay_status = 'paid' from v_supplier_invoices where invoice_key = 'PAY-1')
          and (select pay_status = 'part' and paid = 400 and left_to_pay = 24 * 60 - 400 from v_supplier_invoices where invoice_key = 'PAY-2'),
              'PAY-02 AC1: an opening payment pays the ticked invoices, oldest first');
select expect((select kind = 'opening' and warnings_seen -> 0 ->> 'tone' = 'red' from payments where reference = 'PAYW1'), 'PAY-03 AC3: the warnings shown are kept with the payment');
select record_payment(jsonb_build_object('vendor_id', (select id from vendors where name = 'Peace Enterprises'), 'company_code', 'CMR', 'currency', 'INR',
  'period_month', '2027-08-01', 'kind', 'closing', 'amount', 1140, 'paid_on', '2027-08-31', 'reference', 'PAYW2', 'invoices', '["PAY-2"]'::jsonb));
select expect((select pay_status = 'paid' from v_supplier_invoices where invoice_key = 'PAY-2')
          and (select linked = 1040 and amount = 1140 from v_payment_rates where id = (select id from payments where reference = 'PAYW2')),
              'PAY-02 AC2: the closing payment pays what is left; anything over stays on account');
select expect_error($$insert into payment_allocations (payment_id, vendor_id, company_code, currency, invoice_key, amount)
                      select id, vendor_id, company_code, currency, 'PAY-9', 500 from payments where reference = 'PAYW2'$$, '%more than the payment%');
-- PAY-04 AC2: the rate Wise gave against that day's ECB rate
select expect((select wise_rate = 120 and ecb_rate = 128 and wise_vs_ecb_pct = -6.25 from v_payment_rates where id = (select id from payments where reference = 'PAYW1')),
              'PAY-04 AC2: Wise rate against the ECB rate of the day');
-- PAY-01 AC2: older invoices (before linking began) are marked as such
select expect((select bool_and(before_linking) from v_supplier_invoices where coalesce(invoice_date, period_month) < '2027-01-01'), 'PAY-01 AC2: invoices before linking began are marked');

-- ================================================================ FX-01
reset role;
update margin_products set fx_rate = 119 where name <> 'Pay Margin Product';    -- only our line is above today's rate
update margin_products set fx_rate = 128 where name = 'Pay Margin Product';
select refresh_fx_drop_flag();
set role authenticated;
select test_as(clayton());
select expect((select status = 'open' and message like 'The ₹/£ rate has dropped to 120.00 (20 Aug 2027): 1 product margin was worked out at a higher rate (up to 128.00, 6.3% lower now)%'
                 from flags where rule = 'fx_rate_drop'), 'FX-01 AC1: a warning when today''s rate is over 2% below a margin''s rate');
reset role;
insert into daily_fx_rates (rate_date, inr_per_gbp, eur_inr, eur_gbp) values ('2027-08-21', 126, 105.84, 0.84);    -- 1.6% below: within 2%
select expect((select status = 'resolved' from flags where rule = 'fx_rate_drop'), 'FX-01 AC2: cleared when the rate is back within the limit (checked as each rate arrives)');
