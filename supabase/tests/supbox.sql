-- SUP-12 suppliers in the app; SHP-09 deleting a box needs the super admin's approval (6 Dec 2026). Runs after supplier.sql.
set role authenticated;

-- SUP-12 AC1: the India team adds a new supplier; it is in the list straight away
select test_as(tanvi());
insert into vendors (name, kind, country, default_currency) values ('  Krishna   Pharma Traders ', 'supplier', 'IN', 'INR');
select expect((select name = 'Krishna Pharma Traders' and active and default_currency = 'INR' from vendors where name like 'Krishna%'), 'SUP-12 AC1: added by the India team (spaces tidied), active');
-- SUP-12 AC2: no duplicates: same name ignoring case, spaces and punctuation, or one of a supplier's other names
select expect_error($$insert into vendors (name) values ('krishna pharma-traders')$$, '%Already created: Krishna Pharma Traders%');
select expect_error($$insert into vendors (name) values ('PEACE ENTERPRISES')$$, '%Already created: Peace Enterprises%');
select expect_error($$insert into vendors (name) values ((select aliases[1] from vendors where name = 'Peace Enterprises'))$$, '%Already created: Peace Enterprises%');
-- SUP-12 AC3: only an admin edits or switches a supplier off
update vendors set default_currency = 'GBP', active = false where name = 'Krishna Pharma Traders';
select expect((select default_currency = 'INR' and active from vendors where name = 'Krishna Pharma Traders'), 'SUP-12 AC3: the India team can''t edit or switch off a supplier');
select test_as(clayton());
update vendors set aliases = array['KPT'], notes = 'Mumbai' where name = 'Krishna Pharma Traders';
update vendors set active = false where name = 'Krishna Pharma Traders';
select expect((select not active and aliases = array['KPT'] from vendors where name = 'Krishna Pharma Traders'), 'SUP-12 AC3: an admin edits it and switches it off');
select expect((select count(*) >= 3 from audit_log where table_name = 'vendors' and new_data ->> 'name' = 'Krishna Pharma Traders'), 'SUP-12: every change is in the Audit log');

-- SHP-09 AC1: nobody but the super admin can delete a box straight away
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-06-01', p.id, 'CMR', v.id, 50, 260, 110, 'SUP-4', '2027-06-04' from products p, vendors v where p.name = 'Sup ENO' and v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', 10)) from purchase_lines where invoice_no = 'SUP-4'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'DEL1', 'created_on', '2027-06-05', 'weight_kg', '12'));
delete from shipments where box_no = 'DEL1';
select test_as(clayton());
delete from shipments where box_no = 'DEL1';
select expect((select count(*) = 1 from shipments where box_no = 'DEL1'), 'SHP-09 AC1: the India team and admins can''t delete a box directly');

-- SHP-09 AC1: they ask, with a reason; it becomes a to-do for the super admin
select test_as(tanvi());
select expect_error($$select request_shipment_deletion((select id from shipments where box_no = 'DEL1'), '  ')$$, '%Give a reason%');
select request_shipment_deletion((select id from shipments where box_no = 'DEL1'), 'Created twice by mistake');
select expect_error($$select request_shipment_deletion((select id from shipments where box_no = 'DEL1'), 'again')$$, '%already been asked for%');
select expect((select status = 'pending' and requested_by_name = 'Tanvi' and box_label = 'Box DEL1' from v_shipment_deletion_requests where reason = 'Created twice by mistake'),
              'SHP-09 AC1: the request is saved with who asked and why');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$select request_shipment_deletion((select id from shipments where box_no = 'DEL1'), 'viewer')$$, '%can''t delete boxes%');
select test_as(boss());
select expect((select assigned_to = boss() and rule = 'shipment_deletion' and title = 'Approve deleting Box DEL1: Created twice by mistake' and status = 'open'
                 from cases where id = (select case_id from shipment_deletion_requests where reason = 'Created twice by mistake')),
              'SHP-09 AC1: a to-do for the super admin');

-- SHP-09 AC2: only the super admin approves or rejects
select test_as(clayton());
select expect_error($$select decide_shipment_deletion((select id from shipment_deletion_requests where reason = 'Created twice by mistake'), true)$$, '%Only the super admin%');
select test_as(boss());
select decide_shipment_deletion((select id from shipment_deletion_requests where reason = 'Created twice by mistake'), true, 'OK');
select expect((select count(*) = 0 from shipments where box_no = 'DEL1'), 'SHP-09 AC2: approved: the box is deleted');
select expect((select status = 'approved' and decided_by = boss() and snapshot -> 'box' ->> 'box_no' = 'DEL1' and jsonb_array_length(snapshot -> 'contents') = 1
                 from shipment_deletion_requests where reason = 'Created twice by mistake'), 'SHP-09 AC2: the box and its contents are kept on the request');
select expect((select count(*) = 1 and bool_and(qty = 50) from purchase_lines where invoice_no = 'SUP-4'), 'SHP-09 AC2: its purchase lines stay (unboxed from it)');
select expect((select status = 'resolved' from cases where id = (select case_id from shipment_deletion_requests where reason = 'Created twice by mistake')), 'SHP-09 AC2: the to-do is closed');

-- SHP-09 AC2: rejected: the box stays; AC3: the person who asked can withdraw a request
select test_as(tanvi());
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', 5)) from purchase_lines where invoice_no = 'SUP-4'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'DEL2', 'created_on', '2027-06-06', 'weight_kg', '6'));
select request_shipment_deletion((select id from shipments where box_no = 'DEL2'), 'Wrong company');
select test_as(boss());
select decide_shipment_deletion((select id from shipment_deletion_requests where reason = 'Wrong company'), false, 'Change the company instead');
select expect((select count(*) = 1 from shipments where box_no = 'DEL2') and (select status = 'rejected' and decision_note = 'Change the company instead' from shipment_deletion_requests where reason = 'Wrong company'),
              'SHP-09 AC2: rejected: the box stays, with the super admin''s note');
select test_as(tanvi());
select request_shipment_deletion((select id from shipments where box_no = 'DEL2'), 'Asked again');
select test_as(raj());
select expect_error($$select cancel_shipment_deletion((select id from shipment_deletion_requests where reason = 'Asked again'))$$, '%Only the person who asked%');
select test_as(tanvi());
select cancel_shipment_deletion((select id from shipment_deletion_requests where reason = 'Asked again'));
select expect((select status = 'cancelled' from shipment_deletion_requests where reason = 'Asked again') and (select count(*) = 1 from shipments where box_no = 'DEL2'),
              'SHP-09 AC3: withdrawn by the person who asked; the box stays');

-- SHP-09 AC4: the super admin's own request deletes straight away
select test_as(boss());
select request_shipment_deletion((select id from shipments where box_no = 'DEL2'), 'Not needed');
select expect((select count(*) = 0 from shipments where box_no = 'DEL2') and (select status = 'approved' from shipment_deletion_requests where reason = 'Not needed'),
              'SHP-09 AC4: the super admin deletes in one step (still with a reason, kept)');

-- SHP-09 AC5: New purchase may still remove the empty box it has just made when the lines fail to save
select test_as(tanvi());
insert into shipments (period_month, company_code, box_no, status, weight_kg) values ('2027-06-01', 'CMR', 'DEL3', 'in_transit', 5);
select discard_new_shipment((select id from shipments where box_no = 'DEL3'));
select expect((select count(*) = 0 from shipments where box_no = 'DEL3'), 'SHP-09 AC5: an empty box just made by the same person is removed');
select test_as(clayton());
insert into shipments (period_month, company_code, box_no, status, weight_kg) values ('2027-06-01', 'CMR', 'DEL4', 'in_transit', 5);
select test_as(tanvi());
select discard_new_shipment((select id from shipments where box_no = 'DEL4'));
select expect((select count(*) = 1 from shipments where box_no = 'DEL4'), 'SHP-09 AC5: not someone else''s box');

reset role;
