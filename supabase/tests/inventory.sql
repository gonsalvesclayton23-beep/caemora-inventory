-- INV-01..INV-06 (29 Nov 2026). Runs after losses.sql (Clayton admin, Tanvi and Raj India team, ...c viewer).
create or replace function inv(p_name text) returns v_inventory language sql as $$ select * from v_inventory where name = p_name $$;
grant execute on function inv(text) to authenticated;
set role authenticated;
select test_as(clayton());
insert into products (name) values ('Colgate Gentle Enamel Expert (pack of 4)'), ('Cockroach traps (pack of 10)');
insert into products (name, category) values ('Inventory test bubble wrap', 'consumable');

-- INV-01 AC3/AC4: a new catalogue product appears straight away, not counted; packaging is not listed
select expect((select stock is null and status = 'not_counted' from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-01 AC3/AC4: new product shows, "Not counted yet"');
select expect(not exists (select 1 from v_inventory where name = 'Inventory test bubble wrap'), 'INV: packaging and stationery are not listed');

-- INV-03 AC1/AC4: reorder levels and quantities, admin only, each product its own
select test_as(tanvi());
select expect_error($$select set_reorder((select id from products where name = 'Cockroach traps (pack of 10)'), 1, 1)$$, '%Only an admin%');
select test_as(clayton());
select set_reorder((select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 50, null);
select set_reorder((select id from products where name = 'Cockroach traps (pack of 10)'), 200, 300);
select expect((select reorder_level = 50 from inv('Colgate Gentle Enamel Expert (pack of 4)')) and (select reorder_level = 200 and reorder_qty = 300 from inv('Cockroach traps (pack of 10)')), 'INV-03 AC1/AC4: own levels and quantity');

-- INV-02 AC1: a count, dated (changeable), counted by the person logged in
select save_stock_count('2026-11-29', jsonb_build_array(
  jsonb_build_object('product_id', (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 'qty', 100),
  jsonb_build_object('product_id', (select id from products where name = 'Cockroach traps (pack of 10)'), 'qty', 180)));
select expect((select stock = 100 and counted_on = '2026-11-29' and counted_by_name = 'Clayton' and status = 'ok' from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-02 AC1: counted 100 on 29 Nov by Clayton');
select expect_error($$update count_sessions set counted_by = tanvi()$$, '%permission denied%');

-- INV-03 AC3 / INV-05 AC2: 180 against a level of 200 is Reorder, and a case goes to every admin and India team member
select expect((select status = 'reorder' from inv('Cockroach traps (pack of 10)')), 'INV-03 AC3: 180 ≤ 200 is Reorder');
select expect((select count(*) from cases where rule = 'reorder_needed' and status = 'open' and shared and assigned_to is null
                and title = 'Reorder needed: Cockroach traps (pack of 10), stock 180, order 300') = 1, 'INV-05 AC2: one shared case');
select test_as(tanvi());
select expect((select count(*) from v_my_cases where rule = 'reorder_needed') = 1, 'INV-05 AC2: in Tanvi''s My cases');
select test_as(raj());
select expect((select count(*) from v_my_cases where rule = 'reorder_needed') = 1, 'INV-05 AC2: in Raj''s My cases');
select test_as(clayton());
select expect((select count(*) from v_my_cases where rule = 'reorder_needed') = 1, 'INV-05 AC2: in the admin''s My cases');

-- INV-06 AC1: a Home (UK) box received adds the good units, with box and date in the history
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2026-11-01', p.id, 'CMR', v.id, 40, 100, 10, x.inv, '2026-11-26'
  from (values ('INV-H1'), ('INV-F1')) x(inv), products p, vendors v where p.name = 'Colgate Gentle Enamel Expert (pack of 4)' and v.name = 'Peace Enterprises';
select put_in_box(jsonb_build_array(jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'INV-H1'), 'qty', 30)), null,
                  jsonb_build_object('company_code', 'CMR', 'box_no', 'INV7', 'created_on', '2026-11-27'));
select put_in_box(jsonb_build_array(jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'INV-F1'), 'qty', 10)), null,
                  jsonb_build_object('company_code', 'CMR', 'box_no', 'INVF', 'amazon_shipment_id', 'FBA15INVTEST', 'created_on', '2026-11-27'));
select expect((select stock = 100 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-06: nothing added while in transit');
update shipments set status = 'received', received_on = '2026-12-01' where box_no = 'INV7';
select expect((select stock = 130 and counted = 100 and received_since = 30 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-06 AC1: 100 + 30 = 130');
select expect((select count(*) from v_stock_history where product_id = (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)')
                and kind = 'delivery' and change = 30 and box_label = 'box INV7' and event_date = '2026-12-01' and by_name = 'Tanvi') = 1, 'INV-06 AC1: "+30 received, box INV7, 1 Dec 2026"');

-- INV-06 AC2: an Amazon warehouse box does not change home stock
update shipments set status = 'received', received_on = '2026-12-01' where box_no = 'INVF';
select expect((select stock = 130 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-06 AC2: FBA box: no change');

-- INV-02 AC2 / INV-06 AC4: a count replaces the expected figure, shows the difference, keeps the earlier figures
select test_as(clayton());
select save_stock_count('2026-11-29', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 'qty', 125)));
select expect((select stock = 125 and received_since = 0 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-06 AC4: count replaces: 125');
select expect((select count(*) from v_stock_history where product_id = (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)') and kind = 'count' and change = 125 and expected_before = 130) = 1
          and (select count(*) from v_stock_history where product_id = (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)') and kind = 'count') = 2, 'INV-02 AC2: −5 against expected, earlier count kept');

-- INV-02 AC3: products not in this count keep their stock, marked "Not in this count"
select expect((select stock = 180 and not in_last_count from inv('Cockroach traps (pack of 10)')) and (select in_last_count from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-02 AC3: not in this count');

-- INV-06 AC3: received corrected from 30 to 28 → −2, shown in the history
select test_as(tanvi());
update shipment_items set short_qty = 2 where shipment_id = (select id from shipments where box_no = 'INV7');
select expect((select stock = 123 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-06 AC3: −2');
select expect((select count(*) from v_stock_history where kind = 'delivery_correction' and change = -2 and box_label = 'box INV7') = 1, 'INV-06 AC3: correction in the history');

-- INV-02 AC4: correcting a count keeps old and new, who and when
select test_as(raj());
select correct_count((select id from stock_events where kind = 'count' and qty = 125), 120);
select expect((select count(*) from v_stock_history where kind = 'count_corrected' and old_qty = 125 and change = 120 and by_name = 'Raj' and at > now() - interval '1 minute') = 1, 'INV-02 AC4: correction history');
select expect((select stock = 118 from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-02 AC4: 120 − 2 received since = 118');

-- INV-02 AC5: negative or non-whole numbers are refused
select expect_error($$select save_stock_count('2026-11-29', jsonb_build_array(jsonb_build_object('product_id', (select id from products limit 1), 'qty', -1)))$$, '%Enter a number of units, 0 or more%');
select expect_error($$select save_stock_count('2026-11-29', jsonb_build_array(jsonb_build_object('product_id', (select id from products limit 1), 'qty', 'abc')))$$, '%Enter a number of units, 0 or more%');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$select save_stock_count('2026-11-29', '[]')$$, '%admin or the India team%');

-- INV-03 AC2 / AC5: a count at the level turns Reorder; back above, OK
select test_as(clayton());
select save_stock_count('2026-11-30', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 'qty', 50)));
select expect((select status = 'reorder' from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-03 AC2: 50 at a level of 50 is Reorder');
select save_stock_count('2026-11-30', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 'qty', 60)));
select expect((select status = 'ok' from inv('Colgate Gentle Enamel Expert (pack of 4)')), 'INV-03 AC5: back above the level is OK');
select expect((select status = 'resolved' from cases where rule = 'reorder_needed' and entity_id = (select id from products where name = 'Colgate Gentle Enamel Expert (pack of 4)')), 'INV-03 AC5: its case closed');

-- INV-05 AC1: the reorder list with last supplier and price
select expect((select count(*) from v_reorder_list where name = 'Cockroach traps (pack of 10)' and stock = 180 and reorder_level = 200 and reorder_qty = 300) = 1, 'INV-05 AC1: on the reorder list');
select expect((select last_supplier = 'Peace Enterprises' and last_price = 100 from v_inventory where name = 'Colgate Gentle Enamel Expert (pack of 4)'), 'INV-05 AC1: last supplier and price from Purchases');

-- INV-05 AC3: one India team member marks it Ordered: On order, case closed for everyone, who ordered
select test_as(tanvi());
select mark_ordered((select id from products where name = 'Cockroach traps (pack of 10)'), 'PO-77', '2026-11-30');
select expect((select on_order_ref = 'PO-77' and on_order_date = '2026-11-30' and on_order_by_name = 'Tanvi' from inv('Cockroach traps (pack of 10)')), 'INV-05 AC3: On order, who and when');
select test_as(raj());
select expect((select count(*) from v_my_cases where rule = 'reorder_needed') = 0, 'INV-05 AC3: the case is closed for everyone');
select test_as(clayton());
select expect((select status = 'resolved' and resolved_by = tanvi() from cases where rule = 'reorder_needed' and entity_id = (select id from products where name = 'Cockroach traps (pack of 10)')), 'INV-05 AC3: closed by Tanvi');

-- INV-05 AC5: stock back above the level leaves the list, OK, no longer on order
select save_stock_count('2026-12-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Cockroach traps (pack of 10)'), 'qty', 480)));
select expect((select status = 'ok' and on_order_ref is null from inv('Cockroach traps (pack of 10)')) and not exists (select 1 from v_reorder_list where name = 'Cockroach traps (pack of 10)'), 'INV-05 AC5: left the list, OK');

-- INV-04 AC2/AC3/AC4: overdue flag on the day after the count day; clears when counted; follows the day setting
select set_config('app.today', '', false);
select refresh_count_overdue('2026-12-14');   -- Monday; count day Sunday → due 13 Dec; latest count 2 Dec
select expect((select count(*) from flags where rule = 'stock_count_overdue' and status = 'open' and message = 'Stock count overdue: due Sunday 13 Dec 2026') = 1, 'INV-04 AC2: overdue flag');
select save_stock_count('2026-12-14', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Cockroach traps (pack of 10)'), 'qty', 470)));
select refresh_count_overdue('2026-12-14');
select expect((select count(*) from flags where rule = 'stock_count_overdue' and status = 'open') = 0, 'INV-04 AC3: clears by itself');
update settings set value = '6' where key = 'inventory_count_day';
select refresh_count_overdue('2026-12-21');   -- Monday; count day Saturday → due 19 Dec; latest count 14 Dec (before 13–19 Dec window? no: in it)
select expect((select count(*) from flags where rule = 'stock_count_overdue' and status = 'open') = 0, 'INV-04 AC4: a count on 14 Dec covers Saturday 19 Dec');
select refresh_count_overdue('2026-12-28');   -- due Saturday 26 Dec, window 20–26 Dec: no count
select expect((select count(*) from flags where rule = 'stock_count_overdue' and status = 'open' and message = 'Stock count overdue: due Saturday 26 Dec 2026') = 1, 'INV-04 AC4: follows the new day');
select test_as(tanvi());
update settings set value = '0' where key = 'inventory_count_day';
select expect((select value #>> '{}' from settings where key = 'inventory_count_day') = '6', 'INV-04: only an admin changes the count day');

-- Only deliveries and counts change stock: a loss or a purchase does not
select test_as(clayton());
insert into losses (occurred_on, type, company_code, product_id, qty, unit_cost_gbp) select '2026-12-15', 'expired', 'CMR', id, 5, 1 from products where name = 'Cockroach traps (pack of 10)';
select expect((select stock = 470 from inv('Cockroach traps (pack of 10)')), 'INV: a loss does not change stock (the count corrects it)');
reset role;
select test_as(null);
