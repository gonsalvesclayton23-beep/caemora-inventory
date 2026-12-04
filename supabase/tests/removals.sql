-- RET-06 (removal orders: order → products → shipments; disposal and liquidation orders; two chase checks; claim deadline)
-- and RET-07 (customer returns: how the buyer was refunded; SAFE-T claim / eBay case). Runs after catalogue.sql.
set role authenticated;
select test_as(tanvi());
-- RET-06 AC1: one removal order, two products
insert into removal_orders (company_code, removal_order_id, order_type, requested_on) values ('CMR', 'RO-MULTI1', 'return', '2026-11-01');
insert into removal_lines (order_id, product_id, fnsku, requested_qty, cancelled_qty, disposition)
select (select id from removal_orders where removal_order_id = 'RO-MULTI1'), p.id, x.fnsku, x.req, x.cxl, 'sellable'
  from (values ('Colgate Zig Zag Manual Toothbrush', 'X00281S4KZ', 3, 0), ('Pilot G2 Rollerball', 'X0027JAADH', 4, 1)) x(name, fnsku, req, cxl)
  join products p on p.name = x.name;
select expect((select count(*) from v_removal_lines where removal_order_id = 'RO-MULTI1') = 2, 'RET-06 AC1: one order, two products');
select expect((select status = 'in_process' from v_removal_orders where removal_order_id = 'RO-MULTI1'), 'RET-06 AC1: In process until everything is shipped or cancelled');
-- RET-06 AC1: shipments, each with its own tracking; the 261112U1E case (two parcels for one product)
select add_removal_shipment((select id from removal_orders where removal_order_id = 'RO-MULTI1'), 'royal_mail', 'QDPARCEL1', '2026-11-10',
  jsonb_build_array(jsonb_build_object('line', (select id from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X00281S4KZ'), 'qty', 2),
                    jsonb_build_object('line', (select id from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X0027JAADH'), 'qty', 3)));
select add_removal_shipment((select id from removal_orders where removal_order_id = 'RO-MULTI1'), 'royal_mail', 'QDPARCEL2', '2026-11-12',
  jsonb_build_array(jsonb_build_object('line', (select id from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X00281S4KZ'), 'qty', 1)));
select expect((select count(*) from returns where removal_order_id = 'RO-MULTI1' and kind = 'removal') = 3, 'RET-06 AC1: one row per product per parcel');
select expect((select shipped_qty = 3 and outstanding_qty = 0 from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X00281S4KZ'), 'RET-06 AC1: 3 of 3 shipped, in two parcels');
select expect((select shipped_qty = 3 and cancelled_qty = 1 and outstanding_qty = 0 from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X0027JAADH'), 'RET-06 AC3: 3 shipped + 1 cancelled = all of 4');
select expect((select status = 'completed' from v_removal_orders where removal_order_id = 'RO-MULTI1'), 'RET-06 AC1: Completed when all shipped or cancelled');
select expect_error($$select add_removal_shipment((select id from removal_orders where removal_order_id = 'RO-MULTI1'), 'royal_mail', 'QDTOOMANY', '2026-11-13',
  jsonb_build_array(jsonb_build_object('line', (select id from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X00281S4KZ'), 'qty', 1)))$$, '%more than is left to ship%');
-- RET-06 AC3: short counts against what was shipped in that parcel (not what was requested)
select receive_return((select id from returns where tracking_no = 'QDPARCEL1' and fnsku = 'X0027JAADH'), '2026-11-15', 3, '[{"condition":"new_unopened","qty":3}]');
select expect((select short_qty = 0 from v_returns where tracking_no = 'QDPARCEL1' and fnsku = 'X0027JAADH'), 'RET-06 AC3: 3 of 3 shipped: nothing short (the cancelled one stays at Amazon)');
select expect((select received_qty = 3 from v_removal_lines where removal_order_id = 'RO-MULTI1' and fnsku = 'X0027JAADH'), 'RET-06: the line totals what was received');

-- RET-06 AC2: a Disposal order never arrives: straight to a loss; a Liquidation order's money is a reimbursement
insert into removal_orders (company_code, removal_order_id, order_type, requested_on) values ('CMR', 'RO-DISP1', 'disposal', '2026-11-05');
insert into removal_lines (order_id, product_id, requested_qty, disposed_qty, loss_reason)
select (select id from removal_orders where removal_order_id = 'RO-DISP1'), id, 81, 81, 'hazmat' from products where name = 'Science Kit R';
select expect((select qty = 81 and reason = 'hazmat' and source = 'disposal' from losses where removal_line_id = (select id from v_removal_lines where removal_order_id = 'RO-DISP1')),
              'RET-06 AC2: 81 disposed → a loss, reason Hazmat');
select expect((select status = 'completed' from v_removal_orders where removal_order_id = 'RO-DISP1'), 'RET-06 AC2: nothing to ship or receive');
insert into removal_orders (company_code, removal_order_id, order_type, requested_on) values ('CMR', 'RO-LIQ1', 'liquidation', '2026-11-06');
insert into removal_lines (order_id, product_id, requested_qty, disposed_qty, liquidation_gbp)
select (select id from removal_orders where removal_order_id = 'RO-LIQ1'), id, 10, 10, 4.5 from products where name = 'Fruit Salt Regular 100g';
select expect((select l.qty = 10 and l.reason = 'liquidation' and r.amount = 4.5 and r.reference = 'Liquidation RO-LIQ1'
                from losses l join loss_reimbursements r on r.loss_id = l.id where l.removal_line_id = (select id from v_removal_lines where removal_order_id = 'RO-LIQ1')),
              'RET-06 AC2: liquidation: a loss and the £4.50 paid back');
-- changing the disposed quantity follows on the loss
update removal_lines set disposed_qty = 80 where order_id = (select id from removal_orders where removal_order_id = 'RO-DISP1');
select expect((select qty = 80 from losses where removal_line_id = (select id from v_removal_lines where removal_order_id = 'RO-DISP1')), 'RET-06: the loss follows the disposed quantity');

-- RET-06 AC4: two chase checks: still "in process" after 60 days; shipped but not received after 14 days
insert into removal_orders (company_code, removal_order_id, order_type, requested_on) values ('CMR', 'RO-SLOW1', 'return', '2026-09-01');
insert into removal_lines (order_id, product_id, requested_qty)
select (select id from removal_orders where removal_order_id = 'RO-SLOW1'), id, 5 from products where name = 'Pilot G2 Rollerball';
select test_as(clayton());
select refresh_return_flags(null, '2026-12-08');
select expect((select count(*) from cases where rule = 'removal_in_process' and entity_type = 'removal_orders' and status = 'open'
                and entity_id = (select id from removal_orders where removal_order_id = 'RO-SLOW1')
                and title = 'Removal still in process: RO-SLOW1, 5 units not shipped 98 days after the request') = 1, 'RET-06 AC4: "Removal still in process" after 60 days');
select expect(not exists (select 1 from cases where rule = 'removal_in_process' and entity_id = (select id from removal_orders where removal_order_id = 'RO-MULTI1')), 'RET-06 AC4: all shipped: no check');
select expect((select count(*) from cases where rule = 'removal_not_received' and entity_type = 'returns' and status = 'open'
                and entity_id = (select id from returns where tracking_no = 'QDPARCEL2')) = 1, 'RET-06 AC4: parcel 2 shipped 12 Nov, not received by 8 Dec: "Raise Amazon case"');
select expect(not exists (select 1 from cases where rule = 'chase_return' and entity_id = (select id from returns where tracking_no = 'QDPARCEL2')), 'RET-06 AC4: a removal is not a "Chase return"');
-- RET-06 AC5: an Amazon case is due before Amazon's claim window closes (a setting)
select expect((select due_on <= '2026-11-12'::date + (select (value #>> '{}')::int from settings where key = 'amazon_claim_days')
                from cases where rule = 'removal_not_received' and entity_id = (select id from returns where tracking_no = 'QDPARCEL2')), 'RET-06 AC5: due before the claim window closes');

-- RET-07 AC1: how the buyer was refunded; a returnless refund means nothing comes back: a loss straight away
select test_as(tanvi());
insert into returns (kind, platform, company_code, product_id, qty, return_reason, refund_type, refund_on, refund_gbp, return_postage_gbp, tracking_date)
select 'customer', 'AMAZON_FBM', 'CMR', id, 1, 'Item defective', 'returnless', '2026-11-20', 8.99, null, '2026-11-20' from products where name = 'Pilot G2 Rollerball';
select expect((select status = 'not_received' and refund_type = 'returnless' from v_returns where refund_type = 'returnless'), 'RET-07 AC1: returnless refund: nothing coming back');
select expect((select qty = 1 and reason = 'refunded_no_return' and source = 'customer_return' from losses where return_id = (select id from returns where refund_type = 'returnless')),
              'RET-07 AC1: a loss "Refunded without return"');
select expect(not exists (select 1 from flags where rule = 'chase_return' and entity_id = (select id from returns where refund_type = 'returnless') and status = 'open'), 'RET-07 AC1: and no chase');
insert into returns (kind, platform, company_code, product_id, qty, refund_type, refund_on, refund_gbp, return_postage_gbp, carrier, tracking_no, tracking_date)
select 'customer', 'EBAY', 'YD', id, 2, 'first_scan', '2026-11-21', 20, 3.2, 'royal_mail', 'VXEBAY2', '2026-11-21' from products where name = 'Pilot G2 Rollerball';
select expect((select refund_type = 'first_scan' and return_postage_gbp = 3.2 from returns where tracking_no = 'VXEBAY2'), 'RET-07 AC1: refund on first scan, with the return postage we paid');
-- RET-07 AC2: the claim is named for the platform: SAFE-T claim (Amazon FBM), eBay case (eBay)
select receive_return((select id from returns where tracking_no = 'VXEBAY2'), '2026-11-25', 1, '[{"condition":"opened_sellable","qty":1}]');
select test_as(clayton());
select expect((select title like 'eBay case: 1 short, eBay return VXEBAY2,%' from cases where rule = 'platform_case' and entity_id = (select id from returns where tracking_no = 'VXEBAY2')),
              'RET-07 AC2: "eBay case: 1 short, …"');
reset role;
