-- LOS-05..LOS-07 (5 Dec 2026): Refunds & losses: one register with reasons, sources, values (£ and ₹) and reimbursements.
-- Runs after removals.sql.
set role authenticated;
select test_as(clayton());
insert into products (name) values ('Shortage test ENO'), ('Shortage test Floss'), ('Betadine L');

-- LOS-05 AC3: a box shortage case closed "Not recovered" → a loss of the short units; "Amazon reimbursed £x" → a loss and a reimbursement
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-02-01', p.id, 'ARC', v.id, x.qty, 100, 10, 'PE-LOS5', '2027-02-02'
  from (values ('Shortage test ENO', 134), ('Shortage test Floss', 50)) x(name, qty) join products p on p.name = x.name, vendors v where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', qty)) from purchase_lines where invoice_no = 'PE-LOS5'),
                  null, jsonb_build_object('company_code', 'ARC', 'box_no', 'L5', 'amazon_shipment_id', 'FBA15LOSS5', 'created_on', '2027-02-03'));
update shipment_items set short_qty = 2 where shipment_id = (select id from shipments where box_no = 'L5') and purchase_line_id = (select id from purchase_lines where invoice_no = 'PE-LOS5' and qty = 134);
update shipment_items set short_qty = 1 where shipment_id = (select id from shipments where box_no = 'L5') and purchase_line_id = (select id from purchase_lines where invoice_no = 'PE-LOS5' and qty = 50);
update shipments set status = 'received_partial', received_on = '2027-02-10', received_by = 'Amazon' where box_no = 'L5';
select test_as(clayton());
reset role;
create or replace function box_case(p_product text) returns bigint language sql security definer as $$
  select c.id from cases c join shipment_items i on i.id = c.entity_id join purchase_lines pl on pl.id = i.purchase_line_id join products p on p.id = pl.product_id
   where c.rule = 'raise_amazon_case' and c.entity_type = 'shipment_items' and p.name = p_product order by c.id desc limit 1 $$;
grant execute on function box_case(text) to authenticated;
set role authenticated;
select test_as(clayton());
select resolve_cases(jsonb_build_array(
  jsonb_build_object('case', box_case('Shortage test ENO'), 'outcome', 'not_recovered', 'note', 'units sent 134, 2 short'),
  jsonb_build_object('case', box_case('Shortage test Floss'), 'outcome', 'amazon_reimbursed', 'gbp', 5, 'ref', 'AMZ-R-55')));
select expect((select qty = 2 and reason = 'shipment_shortage' and source = 'shipment_shortage' and shipment_item_id is not null and case_id = box_case('Shortage test ENO')
                and unit_cost_inr = 110 and unit_cost_gbp > 0 from losses where case_id = box_case('Shortage test ENO')),
              'LOS-05 AC3: "Not recovered" → a loss of 2, reason Shipment shortage, at the line''s landed cost');
select expect((select l.qty = 1 and r.amount = 5 and r.reference = 'AMZ-R-55' from losses l join loss_reimbursements r on r.loss_id = l.id where l.case_id = box_case('Shortage test Floss')),
              'LOS-05 AC3: "Amazon reimbursed £5" → a loss and a £5 reimbursement');

-- LOS-05 AC1: every loss links back to its source
select expect((select source_link = '/shipments/' || (select id from shipments where box_no = 'L5') from v_losses where case_id = box_case('Shortage test ENO')), 'LOS-05 AC1: a box shortage opens its box');
select expect((select source_link like '/returns/%' and source_label like 'removal 2609301AJM%' from v_losses where reason = 'expired' and source = 'amazon_removal' limit 1), 'LOS-05 AC1: a return or removal opens it');
select expect((select source_link = '/returns/removals/' || (select id from removal_orders where removal_order_id = 'RO-DISP1') from v_losses where removal_line_id is not null and reason = 'hazmat'),
              'LOS-05 AC1: a disposal opens its removal order');

-- LOS-05 AC2: value = units × landed cost (£, and ₹ when the cost was in ₹); no landed cost → "Value needed" until entered by hand
select expect((select goods_inr = 880 and goods_gbp = round(8 * unit_cost_gbp, 2) from v_losses where reason = 'expired' and source = 'amazon_removal' limit 1), 'LOS-05 AC2: 8 × £ cost; and 8 × ₹110 = ₹880 shown separately');
select expect((select value_missing from v_losses where reason = 'lost_in_post' and source = 'customer_return' limit 1), 'LOS-05 AC2: no landed cost: "Value needed"');
update losses set unit_cost_gbp = 2.5, value_by_hand = true where id = (select id from v_losses where reason = 'lost_in_post' and source = 'customer_return' limit 1);
select expect((select not value_missing and value_by_hand from v_losses where reason = 'lost_in_post' and source = 'customer_return' limit 1), 'LOS-05 AC2: entered by hand, and marked so');

-- LOS-05 AC4: a manual loss
insert into losses (occurred_on, reason, company_code, product_id, qty, unit_cost_gbp, value_by_hand, notes)
select '2026-08-15', 'other', 'YD', id, 1, 3, true, 'Betadine label' from products where name = 'Betadine L';
select expect((select source = 'manual' and gross_gbp = 3 and value_by_hand from v_losses where notes = 'Betadine label'), 'LOS-05 AC4: saved with source Manual, £3.00');

-- LOS-06 AC1/AC2: Science Kit, 81 units; £90 reimbursed for 41: gross, reimbursed, net; 40 units still open
insert into losses (occurred_on, reason, source, company_code, product_id, qty, unit_cost_gbp, value_by_hand, reference)
select '2026-08-20', 'hazmat', 'disposal', 'CMR', id, 81, 2, true, 'SCI-HAZ' from products where name = 'Science Kit R';
insert into loss_reimbursements (loss_id, paid_on, amount, currency, units, reference) select id, '2026-08-28', 90, 'GBP', 41, 'AMZ-REIMB-90' from losses where reference = 'SCI-HAZ';
select expect((select gross_gbp = 162 and reimbursed_gbp = 90 and net_gbp = 72 and units_reimbursed = 41 and units_open = 40 from v_losses where reference = 'SCI-HAZ'),
              'LOS-06 AC1: gross £162, reimbursed £90, net £72; 40 units still open');
select expect((select paid_on = '2026-08-28' and amount = 90 and reference = 'AMZ-REIMB-90' and recorded_by_name = 'Clayton' from v_loss_reimbursements where reference = 'AMZ-REIMB-90'),
              'LOS-06 AC2: the reimbursement shows date, amount, reference and who recorded it');
-- the India team records losses and reimbursements too (Clayton's answer); viewers only read
select test_as(tanvi());
insert into loss_reimbursements (loss_id, paid_on, amount, currency, reference) select id, '2026-08-29', 1, 'GBP', 'TANVI-1' from losses where reference = 'SCI-HAZ';
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$insert into loss_reimbursements (loss_id, paid_on, amount) select id, '2026-08-29', 1 from losses where reference = 'SCI-HAZ'$$, '%row-level security%');
reset role;
