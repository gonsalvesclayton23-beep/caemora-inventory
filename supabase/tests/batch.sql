-- INV-07 (save a count row by row) and FLG-04 (related cases resolved together). Runs after sales_group.sql.
set role authenticated;
select test_as(clayton());
insert into products (name) values ('Grp ENO A'), ('Grp Floss B'), ('Grp Brush C');

-- INV-07 AC2: rows saved one by one from the same count sheet make one count (the sheet passes the count's number on)
select test_as(tanvi());
create temporary table sheet as select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp ENO A'), 'qty', 5))) as sid;
grant select on sheet to authenticated;
select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp Floss B'), 'qty', 7)), (select sid from sheet));
select expect((select count(*) from count_sessions where counted_on = '2027-01-02' and counted_by = tanvi()) = 1, 'INV-07 AC2: two row saves are one count');
select expect((select count(distinct product_id) from stock_events where kind = 'count' and session_id = (select sid from sheet)) = 2, 'INV-07 AC2: both products in that count');
select expect((select stock = 5 and in_last_count from v_inventory where name = 'Grp ENO A') and (select stock = 7 and in_last_count from v_inventory where name = 'Grp Floss B'), 'INV-07 AC2: both show as in the latest count');
select expect((select stock is null from v_inventory where name = 'Grp Brush C'), 'INV-07 AC2: a product not saved keeps its stock');
-- AC3: saving a product again in that count replaces its figure; the old one is kept
select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp ENO A'), 'qty', 6)), (select sid from sheet));
select expect((select count(*) from stock_events where kind = 'count' and session_id = (select sid from sheet) and product_id = (select id from products where name = 'Grp ENO A')) = 1,
  'INV-07 AC3: still one figure for the product in that count');
select expect((select stock from v_inventory where name = 'Grp ENO A') = 6, 'INV-07 AC3: the new figure counts');
select expect((select old_qty = 5 and new_qty = 6 and by = tanvi() from stock_event_edits order by id desc limit 1), 'INV-07 AC3: the old figure is kept, with who');
-- the same figure again changes nothing
select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp ENO A'), 'qty', 6)), (select sid from sheet));
select expect((select count(*) from stock_event_edits where new_qty = 6 and old_qty = 5) = 1, 'INV-07: saving the same figure again adds nothing');
-- opening the count sheet again later is a new count (as before); so is someone else's count
select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp Floss B'), 'qty', 8)));
select expect((select count(*) from count_sessions where counted_on = '2027-01-02' and counted_by = tanvi()) = 2, 'INV-07: a new visit to the count sheet is a new count');
select test_as(clayton());
select save_stock_count('2027-01-02', jsonb_build_array(jsonb_build_object('product_id', (select id from products where name = 'Grp Brush C'), 'qty', 3)), (select sid from sheet));
select expect((select counted_by = clayton() from count_sessions order by id desc limit 1), 'INV-07: someone else can''t add to your count; theirs is their own');
-- FLG-04: one Amazon box with three products short; three lines on one invoice with no file attached
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-01-01', p.id, 'ARC', v.id, 10, 100, 10, 'PE-G1', '2027-01-05'
  from products p, vendors v where p.name in ('Grp ENO A', 'Grp Floss B', 'Grp Brush C') and v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', qty)) from purchase_lines where invoice_no = 'PE-G1'),
                  null, jsonb_build_object('company_code', 'ARC', 'box_no', 'G1', 'amazon_shipment_id', 'FBA15GROUP1', 'created_on', '2027-01-06'));
update shipment_items set short_qty = 1 where shipment_id = (select id from shipments where box_no = 'G1');
update shipments set status = 'received_partial', received_on = '2027-01-10', received_by = 'Amazon' where box_no = 'G1';

reset role;
create or replace function grp_cases(p_rule text) returns bigint[] language sql security definer as $$   -- sees every case, for the test
  select array_agg(id order by id) from v_cases where rule = p_rule and group_label in ('FBA15GROUP1', 'Invoice PE-G1 (Peace Enterprises)') $$;
grant execute on function grp_cases(text) to authenticated;
set role authenticated;
select test_as(clayton());
-- AC1: the box's cases share one group; so do the invoice's
select expect((select count(*) = 3 and count(distinct group_key) = 1 and min(group_label) = 'FBA15GROUP1' from v_cases where id = any (grp_cases('raise_amazon_case'))),
  'FLG-04 AC1: the three box cases are one group, named after the shipment');
select test_as(tanvi());
select expect((select count(*) = 3 and count(distinct group_key) = 1 and min(group_label) = 'Invoice PE-G1 (Peace Enterprises)' from v_cases where id = any (grp_cases('missing_invoice_file'))),
  'FLG-04 AC1: the three invoice cases are one group, named after the invoice');

-- AC3: someone else's cases can't be resolved by you; nothing changes
select expect_error($$select set_case_reference_many(grp_cases('raise_amazon_case'), '1')$$, '%not assigned to you%');
select test_as(clayton());
select expect((select bool_and(status = 'open' and external_ref is null) from cases where id = any (grp_cases('raise_amazon_case'))), 'FLG-04 AC3: nothing changed by the refused attempt');

-- AC2: one Amazon case ID for all three
select set_case_reference_many(grp_cases('raise_amazon_case'), '15155500001');
select expect((select bool_and(status = 'in_progress' and external_ref = '15155500001') from cases where id = any (grp_cases('raise_amazon_case'))), 'FLG-04 AC2/AC5: one reference on all three, each now In progress');
select expect((select count(*) from case_events where kind = 'reference' and case_id = any (grp_cases('raise_amazon_case'))) = 3, 'FLG-04 AC2: each case has its own history entry');
select expect((select count(*) from shipment_items where amazon_case_id = '15155500001') = 3, 'FLG-04 AC2: the case ID is on each box line');

-- AC3: resolve all, each with its own outcome; one bad line and nothing is resolved
select expect_error($$select resolve_cases((select jsonb_agg(jsonb_build_object('case', id, 'outcome', 'amazon_reimbursed', 'gbp', case when n = 1 then 0 else 11 end))
  from (select id, row_number() over (order by id) n from cases where id = any (grp_cases('raise_amazon_case'))) x))$$, '%reimbursed%');
select expect((select bool_and(status = 'in_progress') from cases where id = any (grp_cases('raise_amazon_case'))), 'FLG-04 AC3: all or nothing');
select resolve_cases((select jsonb_agg(jsonb_build_object('case', id, 'outcome', 'amazon_reimbursed', 'gbp', 10 + n, 'note', 'one claim'))
  from (select id, row_number() over (order by id) n from cases where id = any (grp_cases('raise_amazon_case'))) x));
select expect((select bool_and(status = 'resolved' and resolution = 'outcome') and sum(outcome_gbp) = 36 from cases where id = any (grp_cases('raise_amazon_case'))),
  'FLG-04 AC3: all three resolved with their own amounts (£11 + £12 + £13)');
select expect((select count(*) from shipment_items where amazon_case_id = '15155500001' and outcome = 'amazon_reimbursed') = 3, 'FLG-04 AC3: outcomes on the box lines');

-- the India team resolves their invoice cases together, with one note
select test_as(tanvi());
select resolve_cases((select jsonb_agg(jsonb_build_object('case', id, 'note', 'Invoice requested from Peace')) from unnest(grp_cases('missing_invoice_file')) id));
select expect((select bool_and(status = 'resolved' and resolution_note = 'Invoice requested from Peace') from cases where id = any (grp_cases('missing_invoice_file'))), 'FLG-04 AC3: the invoice cases resolved together');
-- AC5: a resolved case can be reopened by its owner
select set_case_status((grp_cases('missing_invoice_file'))[1], 'open');
select expect((select status = 'open' from cases where id = (grp_cases('missing_invoice_file'))[1]), 'FLG-04 AC5: Reopen still works');
reset role;
