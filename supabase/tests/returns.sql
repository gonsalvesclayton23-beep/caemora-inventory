-- RET-01..RET-05 (4 Dec 2026): customer returns and Amazon removals. Runs after issues.sql.
set role authenticated;
select test_as(clayton());
insert into products (name) values ('Colgate Zig Zag Manual Toothbrush'), ('Mercedes Benz Bonnet Raised Star Emblem'), ('Fruit Salt Regular 100g'), ('Pilot G2 Rollerball'), ('Science Kit R');
insert into listings (product_id, company_code, channel, asin, fnsku)
select id, 'CMR', 'FBA', x.asin, x.fnsku from products p join (values ('Colgate Zig Zag Manual Toothbrush', 'B0778ZVFSN', 'X00281S4KZ'),
  ('Fruit Salt Regular 100g', 'B0CWH8V7HT', 'X0023RRD15'), ('Pilot G2 Rollerball', 'B06XZ6YXSY', 'X0027JAADH')) x(name, asin, fnsku) on x.name = p.name;
-- Fruit Salt was bought at ₹100 + ₹10 courier a unit (its landed cost)
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2026-11-01', p.id, 'CMR', v.id, 50, 100, 10, 'PE-RET1', '2026-11-20' from products p, vendors v where p.name = 'Fruit Salt Regular 100g' and v.name = 'Peace Enterprises';

reset role;
create or replace function ret(p_key text) returns bigint language sql security definer as $$
  select id from returns where coalesce(removal_order_id, tracking_no) = p_key order by id limit 1 $$;
create or replace function part_of(p_key text) returns bigint language sql security definer as $$
  select min(id) from return_parts where return_id = ret(p_key) $$;
create or replace function stock_now(p_name text) returns integer language sql security definer as $$
  select coalesce(stock, 0) from v_inventory where name = p_name $$;
grant execute on function ret(text), part_of(text), stock_now(text) to authenticated;
set role authenticated;

-- RET-01 AC1: an Amazon removal, matched by FNSKU, In transit
select test_as(tanvi());
insert into returns (kind, company_code, removal_order_id, removal_date, fnsku, qty, dispatched_qty, carrier, tracking_no, tracking_date)
values ('removal', 'CMR', '261112U1E', '2026-11-12', 'X00281S4KZ', 1, 1, 'royal_mail', 'QD366867338GB', '2026-11-14');
select expect((select product_name = 'Colgate Zig Zag Manual Toothbrush' and matched_by = 'fnsku' and status = 'in_transit' and created_by = tanvi()
                from v_returns where id = ret('261112U1E')), 'RET-01 AC1: saved, matched to Colgate Zig Zag Manual Toothbrush, In transit');
-- RET-01 AC2: an eBay return for Al Store, matched by name
insert into returns (kind, platform, company_code, product_text, qty, return_reason, carrier, tracking_no, tracking_date)
values ('customer', 'EBAY', 'ALS', 'Mercedes Benz Bonnet Raised Star Emblem', 1, 'Doesn''t fit', 'royal_mail', 'VX628237048GB', '2026-11-23');
select expect((select product_name = 'Mercedes Benz Bonnet Raised Star Emblem' and matched_by = 'name' and status = 'in_transit' and platform = 'EBAY'
                from v_returns where id = ret('VX628237048GB')), 'RET-01 AC2: saved with status In transit');
-- RET-01: no match → flagged "Product not in catalogue", and no product is created
-- (PRD-10: only an imported row can be saved without a catalogue product)
insert into returns (kind, platform, company_code, product_text, qty, carrier, tracking_no, tracking_date, import_ref)
values ('customer', 'EBAY', 'YD', 'Mystery widget', 1, 'evri', 'EVRI-MYSTERY', '2026-11-25', 'test row');
select expect((select product_id is null and matched_by = 'none' from returns where id = ret('EVRI-MYSTERY')), 'RET-01: no match');
select expect(not exists (select 1 from products where name = 'Mystery widget'), 'RET-01: the product is never created');
reset role;
select expect((select count(*) from flags where rule = 'product_not_in_catalogue' and entity_type = 'returns' and entity_id = ret('EVRI-MYSTERY') and status = 'open'
                and message = 'Product not in catalogue: Mystery widget') = 1, 'RET-01: flagged "Product not in catalogue"');
set role authenticated;
-- viewers read but can't add
select test_as('00000000-0000-0000-0000-00000000000c');
select expect((select count(*) from v_returns) >= 3, 'Access: a viewer reads returns');
select expect_error($$insert into returns (kind, company_code, product_text, qty) values ('customer', 'CMR', 'x', 1)$$, '%row-level security%');
select expect_error($$select receive_return(ret('261112U1E'), '2026-11-16', 1, '[{"condition":"new_unopened","qty":1}]')$$, '%Only an admin or the India team%');

-- RET-02 AC1: received 16 Nov 2026, 1, New/Unopened, by the person signed in
select test_as(tanvi());
select receive_return(ret('261112U1E'), '2026-11-16', 1, '[{"condition":"new_unopened","qty":1}]');
select expect((select status = 'received' and received_on = '2026-11-16' and received_qty = 1 and received_by = tanvi() and received_by_display = 'Tanvi'
                from v_returns where id = ret('261112U1E')), 'RET-02 AC1: Received, by Tanvi');
-- RET-02 AC4: one parcel, different conditions; the parts must add up
insert into returns (kind, company_code, removal_order_id, removal_date, fnsku, qty, dispatched_qty, carrier, tracking_no, tracking_date)
values ('removal', 'CMR', 'R-SPLIT4', '2026-11-20', 'X0027JAADH', 4, 4, 'royal_mail', 'QDSPLIT4', '2026-11-21');
select expect_error($$select receive_return(ret('R-SPLIT4'), '2026-11-25', 4, '[{"condition":"opened_sellable","qty":3},{"condition":"opened_unsellable","qty":2}]')$$, '%must add up to the quantity received (4)%');
select receive_return(ret('R-SPLIT4'), '2026-11-25', 4, '[{"condition":"opened_sellable","qty":3},{"condition":"opened_unsellable","qty":1}]');
select expect((select count(*) = 2 and sum(qty) = 4 from return_parts where return_id = ret('R-SPLIT4')), 'RET-02 AC4: split 3 + 1');
-- RET-02 AC2: dispatched 2, 1 received → "1 of 2, 1 short", and a "Raise Amazon case" case
insert into returns (kind, company_code, removal_order_id, removal_date, fnsku, qty, dispatched_qty, carrier, tracking_no, tracking_date)
values ('removal', 'CMR', 'R-SHORT1', '2026-11-20', 'X0027JAADH', 2, 2, 'royal_mail', 'QDSHORT1', '2026-11-21');
select receive_return(ret('R-SHORT1'), '2026-11-25', 1, '[{"condition":"new_unopened","qty":1}]');
select expect((select expected_qty = 2 and short_qty = 1 and status = 'received' from v_returns where id = ret('R-SHORT1')), 'RET-02 AC2: 1 of 2, 1 short');
select test_as(clayton());
select expect((select count(*) from cases where rule = 'removal_short' and entity_type = 'returns' and entity_id = ret('R-SHORT1') and status = 'open'
                and title = '1 short, removal R-SHORT1, Pilot G2 Rollerball') = 1, 'RET-05 AC2: "1 short, removal R-SHORT1, Pilot G2 Rollerball"');
-- RET-02 AC3: corrected later: old, new, who and when kept; the shortage clears
select test_as(tanvi());
select receive_return(ret('R-SHORT1'), '2026-11-25', 2, '[{"condition":"new_unopened","qty":2}]');
reset role;
select expect((select count(*) from audit_log where table_name = 'returns' and action = 'UPDATE' and row_key = ret('R-SHORT1')::text and changed_by = tanvi()
                and (old_data ->> 'received_qty')::int = 1 and (new_data ->> 'received_qty')::int = 2) = 1, 'RET-02 AC3: correction in the change history');
select expect((select status = 'resolved' and resolution = 'fix' from cases where rule = 'removal_short' and entity_id = ret('R-SHORT1')), 'RET-02 AC3: nothing short now; the case closed itself');
set role authenticated;

-- RET-03 AC1: Back to inventory: home stock +1; "+1 returned, removal 261112U1E"
select test_as(tanvi());
create temporary table before_stock as select stock_now('Colgate Zig Zag Manual Toothbrush') as n;
grant select on before_stock to authenticated;
select action_return_part(part_of('261112U1E'), 'back_to_inventory', '2026-11-16', null, null);
select expect(stock_now('Colgate Zig Zag Manual Toothbrush') = (select n from before_stock) + 1, 'RET-03 AC1: home stock +1');
select expect((select count(*) from v_stock_history where product_id = (select id from products where name = 'Colgate Zig Zag Manual Toothbrush')
                and kind = 'return' and change = 1 and return_label = 'removal 261112U1E' and by_name = 'Tanvi') = 1, 'RET-03 AC1: "+1 returned, removal 261112U1E"');
-- RET-03 AC5: Actioned, with the action, date, who and remark
select expect((select status = 'actioned' from v_returns where id = ret('261112U1E'))
          and (select action = 'back_to_inventory' and action_on = '2026-11-16' and action_by = tanvi() and state = 'done' from return_parts where id = part_of('261112U1E')),
              'RET-03 AC5: Actioned, with action, date and who');

-- RET-03 AC2 / RET-05 AC4: Dispose 8 × Fruit Salt, "Expired 06/2026": no stock change; a loss at landed cost; a reimbursement check
insert into returns (kind, company_code, removal_order_id, removal_date, fnsku, qty, dispatched_qty, carrier, tracking_no, tracking_date)
values ('removal', 'CMR', '2609301AJM', '2026-09-30', 'X0023RRD15', 8, 8, 'royal_mail', 'WU900942763GB', '2026-10-02');
select receive_return(ret('2609301AJM'), '2026-10-06', 8, '[{"condition":"opened_unsellable","qty":8}]');
create temporary table fs_before as select stock_now('Fruit Salt Regular 100g') as n;
grant select on fs_before to authenticated;
select action_return_part(part_of('2609301AJM'), 'dispose', '2026-10-06', 'Expired 06/2026', 'expired');
select expect(stock_now('Fruit Salt Regular 100g') = (select n from fs_before), 'RET-03 AC2: home stock does not change');
select expect((select qty = 8 and reason = 'expired' and source = 'amazon_removal' and return_id = ret('2609301AJM') and return_part_id = part_of('2609301AJM')
                and unit_cost_gbp = landed_cost_gbp((select id from products where name = 'Fruit Salt Regular 100g')) and unit_cost_gbp > 0
                and unit_cost_inr = 110 and notes = 'Expired 06/2026' from losses where return_part_id = part_of('2609301AJM')),
              'RET-03 AC2: a loss of 8, reason Expired, at the landed cost (£, and ₹110 a unit)');
select test_as(clayton());
select expect((select count(*) from cases where rule = 'check_amazon_reimbursement' and entity_id = ret('2609301AJM') and status = 'open') = 1, 'RET-05 AC4: "Check Amazon reimbursement" case');

-- RET-03 AC3: Refurbish → Refurbishing; Refurbished → into home stock
select test_as(tanvi());
create temporary table pen_before as select stock_now('Pilot G2 Rollerball') as n;
grant select on pen_before to authenticated;
select action_return_part((select id from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_sellable'), 'refurbish', '2026-11-26', 'Box damaged, pens fine', null);
select expect((select state = 'refurbishing' from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_sellable'), 'RET-03 AC3: Refurbishing');
select expect(stock_now('Pilot G2 Rollerball') = (select n from pen_before), 'RET-03 AC3: not in stock while refurbishing');
select mark_refurbished((select id from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_sellable'), '2026-11-28');
select expect((select state = 'refurbished' from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_sellable')
          and stock_now('Pilot G2 Rollerball') = (select n from pen_before) + 3, 'RET-03 AC3: Refurbished: +3 to home stock');
-- RET-03 AC4: Send to Amazon FBA: held out of stock, listed "To send to FBA"; Sent records the FBA shipment
select action_return_part((select id from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_unsellable'), 'send_to_fba', '2026-11-26', null, null);
select expect(stock_now('Pilot G2 Rollerball') = (select n from pen_before) + 3, 'RET-03 AC4: held out of home stock');
select expect((select count(*) from v_returns_to_fba where return_id = ret('R-SPLIT4')) = 1, 'RET-03 AC4: listed in To send to FBA');
select mark_sent_fba((select id from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_unsellable'), 'FBA15SENT01', '2026-12-01');
select expect((select count(*) from v_returns_to_fba where return_id = ret('R-SPLIT4')) = 0
          and (select state = 'sent_fba' and fba_shipment_ref = 'FBA15SENT01' from return_parts where return_id = ret('R-SPLIT4') and condition = 'opened_unsellable'),
              'RET-03 AC4: sent with its FBA shipment');

-- RET-04 AC2: 3 customer returns of one product in 30 days → "Frequent returns" warning
insert into returns (kind, platform, company_code, product_text, qty, return_reason, carrier, tracking_no, tracking_date)
values ('customer', 'EBAY', 'YD', 'Mercedes Benz Bonnet Raised Star Emblem', 1, 'Item defective', 'royal_mail', 'VXFREQ2', current_date - 2)  /* relative: the insert checks against the real date */,
       ('customer', 'AMAZON_FBM', 'YD', 'Mercedes Benz Bonnet Raised Star Emblem', 2, 'Item didn''t match description', 'evri', 'VXFREQ3', '2026-11-26');
reset role;
select expect((select count(*) from flags where rule = 'frequent_returns' and entity_type = 'products' and status = 'open'
                and message = 'Frequent returns: Mercedes Benz Bonnet Raised Star Emblem (3 in 30 days)') = 1, 'RET-04 AC2: "Frequent returns" warning');

-- RET-05 AC2: a short customer return → "Open platform case"
set role authenticated;
select test_as(tanvi());
select receive_return(ret('VXFREQ3'), '2026-11-30', 1, '[{"condition":"opened_sellable","qty":1}]');
select test_as(clayton());
select expect((select count(*) from cases where rule = 'platform_case' and entity_id = ret('VXFREQ3') and status = 'open'
                and title = 'SAFE-T claim: 1 short, Amazon FBM return VXFREQ3, Mercedes Benz Bonnet Raised Star Emblem' /* RET-07: named for the platform */) = 1, 'RET-05 AC2: "Open platform case"');

-- RET-05 AC1: in transit for more than 14 days since its tracking date → "Chase return"; closed as not found → Not received (and a loss)
select refresh_return_flags(null, '2026-12-08');
select expect((select count(*) from cases where rule = 'chase_return' and entity_id = ret('VX628237048GB') and status = 'open') = 1, 'RET-05 AC1: "Chase return" (23 Nov + 14 < 8 Dec)');
select expect(not exists (select 1 from cases where rule = 'chase_return' and entity_id = ret('VXFREQ2')), 'RET-05 AC1: a recent tracking date is not yet over 14 days');
-- RET-05 AC3: closed "Not recovered" → a loss for the missing units
select resolve_cases(jsonb_build_array(jsonb_build_object('case', (select id from cases where rule = 'chase_return' and entity_id = ret('VX628237048GB')), 'outcome', 'not_recovered', 'note', 'Royal Mail: lost')));
select expect((select status = 'not_received' from v_returns where id = ret('VX628237048GB')), 'RET-05 AC1: Not received');
select expect((select qty = 1 and reason = 'lost_in_post' and source = 'customer_return' and case_id is not null from losses where return_id = ret('VX628237048GB')), 'RET-05 AC3: a loss for the missing unit');
-- RET-05 AC3: closed "Reimbursed" £5 → a loss and a reimbursement
select test_as(tanvi());
insert into returns (kind, company_code, removal_order_id, removal_date, fnsku, qty, dispatched_qty, carrier, tracking_no, tracking_date)
values ('removal', 'CMR', 'R-SHORT2', '2026-11-20', 'X0023RRD15', 3, 3, 'royal_mail', 'QDSHORT2', '2026-11-21');
select receive_return(ret('R-SHORT2'), '2026-11-25', 1, '[{"condition":"new_unopened","qty":1}]');
select test_as(clayton());
select resolve_cases(jsonb_build_array(jsonb_build_object('case', (select id from cases where rule = 'removal_short' and entity_id = ret('R-SHORT2')), 'outcome', 'reimbursed', 'gbp', 5, 'ref', 'AMZ-REIMB-1')));
select expect((select l.qty = 2 and l.reason = 'shipment_shortage' and l.source = 'amazon_removal' and r.amount = 5 and r.currency = 'GBP' and r.reference = 'AMZ-REIMB-1' and r.recorded_by = clayton()
                from losses l join loss_reimbursements r on r.loss_id = l.id where l.return_id = ret('R-SHORT2')), 'RET-05 AC3: a loss of 2 and a £5 reimbursement');
select expect((select short_outcome = 'reimbursed' from returns where id = ret('R-SHORT2')), 'RET-05: the shortage is settled');
reset role;
