-- SUP-01..SUP-04 (6 Dec 2026): supplier checks: courier per box and per kg, courier per product by month, the courier's own
-- invoice, and a reason for every increase. Runs after losses2.sql.
set role authenticated;
select test_as(clayton());
insert into products (name) values ('Sup ENO'), ('Sup Soap');

-- the India team enters March: ENO ₹260 + ₹105 courier, Soap ₹85 + ₹50 courier, 100 of each, in box S1 (23 kg)
select test_as(tanvi());
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-03-01', p.id, 'CMR', v.id, 100, x.price, x.courier, 'SUP-1', '2027-03-01'
  from (values ('Sup ENO', 260, 105), ('Sup Soap', 85, 50)) x(name, price, courier) join products p on p.name = x.name, vendors v where v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', qty)) from purchase_lines where invoice_no = 'SUP-1'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'S1', 'created_on', '2027-03-02', 'weight_kg', '23'));
select expect((select weight_kg = 23 from shipments where box_no = 'S1'), 'SUP-01 AC1: the box''s weight is saved (entered by the India team)');
select expect_error($$update shipments set weight_kg = 0 where box_no = 'S1'$$, '%check%');

-- SUP-04 AC1: April's ENO courier is ₹110, up from ₹105: the line needs a reason
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
  select '2027-04-01', p.id, 'CMR', v.id, 120, 260, 110, 'SUP-2', '2027-04-01' from products p, vendors v where p.name = 'Sup ENO' and v.name = 'Peace Enterprises'$$,
  '%Courier is up from 105 to 110 for Sup ENO, since invoice SUP-1 (Mar 2027): give a reason%');
select expect_error($$insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
  select '2027-04-01', p.id, 'CMR', v.id, 40, 90, 50, 'SUP-2', '2027-04-01' from products p, vendors v where p.name = 'Sup Soap' and v.name = 'Peace Enterprises'$$,
  '%Price is up from 85 to 90 for Sup Soap%give a reason%');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date, increase_reason)
select '2027-04-01', p.id, 'CMR', v.id, x.qty, x.price, x.courier, 'SUP-2', '2027-04-01', x.why
  from (values ('Sup ENO', 120, 260, 110, 'Heavier box mix this month'), ('Sup Soap', 40, 85, 50, null)) x(name, qty, price, courier, why)
  join products p on p.name = x.name, vendors v where v.name = 'Peace Enterprises';
select expect((select increase_reason = 'Heavier box mix this month' from purchase_lines where invoice_no = 'SUP-2' and courier_per_unit = 110), 'SUP-04 AC1: saved with its reason');
-- same or lower needs no reason; an admin correcting an older line is checked the same way
select expect((select count(*) = 1 from purchase_lines where invoice_no = 'SUP-2' and increase_reason is null), 'SUP-04 AC2: no increase, no reason needed');

-- SUP-01 AC2: April's ENO line (120) is split over S2 (60, 20 kg) and S3 (60 + 40 Soap, no weight: assumed 23 kg)
select put_in_box(jsonb_build_array(jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'SUP-2' and qty = 120), 'qty', 60)),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'S2', 'created_on', '2027-04-03', 'weight_kg', '20'));
select put_in_box(jsonb_build_array(jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'SUP-2' and qty = 120), 'qty', 60),
                                    jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'SUP-2' and qty = 40), 'qty', 40)),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'S3', 'created_on', '2027-04-03'));
select expect((select courier = 15500 and units = 200 and products = 2 and courier_per_kg = 673.91 and not weight_assumed and vendor_name = 'Peace Enterprises'
                 from v_box_courier where box_label = 'Box S1'), 'SUP-01 AC2/AC3: S1: 100 × ₹105 + 100 × ₹50 = ₹15,500; ÷ 23 kg = ₹673.91/kg');
select expect((select courier = 6600 and courier_per_kg = 330 from v_box_courier where box_label = 'Box S2'), 'SUP-01 AC2: a split line counts its units in this box only (60 × ₹110)');
select expect((select courier = 8600 and weight_assumed and weight_used = 23 and courier_per_kg = 373.91 from v_box_courier where box_label = 'Box S3'),
              'SUP-01 AC3: no weight: the assumed 23 kg is used, and marked so');
-- the India team sees each box's own figures (it is their own entry) …
select expect((select count(*) = 3 from v_box_courier where box_label in ('Box S1', 'Box S2', 'Box S3')), 'SUP-01: whoever enters a box sees its courier per kg');

-- SUP-01 AC4: June's box S4 (₹5,500 over 23 kg = ₹239.13) against the median of March to May (S1 673.91, S2 330, S3 373.91 → 373.91)
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-06-01', p.id, 'CMR', v.id, 50, 260, 110, 'SUP-3', '2027-06-01' from products p, vendors v where p.name = 'Sup ENO' and v.name = 'Peace Enterprises';
select put_in_box((select jsonb_agg(jsonb_build_object('line_id', id, 'qty', qty)) from purchase_lines where invoice_no = 'SUP-3'),
                  null, jsonb_build_object('company_code', 'CMR', 'box_no', 'S4', 'created_on', '2027-06-01', 'weight_kg', '23'));

-- SUP-01 AC5 / SUP-02 AC4: … but the comparisons and the per-product history are for admins only (refused by the database)
select expect((select count(*) = 0 from v_supplier_boxes), 'SUP-01 AC5: the India team sees no comparisons');
select expect((select count(*) = 0 from v_supplier_product_months), 'SUP-02 AC4: the India team sees no per-product history');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect((select count(*) = 0 from v_supplier_boxes) and (select count(*) = 0 from v_supplier_product_months), 'SUP-01 AC5 / SUP-02 AC4: viewers neither');

select test_as(clayton());
select expect((select courier_per_kg = 239.13 and usual_per_kg = 373.91 and usual_boxes = 3 and vs_usual_pct = -36.0 from v_supplier_boxes where box_label = 'Box S4'),
              'SUP-01 AC4: usual = median ₹/kg of the 3 months before (₹373.91); S4 is 36% below it');
select expect((select usual_boxes = (select count(*) from v_box_courier y where y.vendor_id = x.vendor_id and y.currency = 'INR' and y.courier > 0
                                      and y.month between '2026-12-01' and '2027-02-01') from v_supplier_boxes x where box_label = 'Box S1'),
              'SUP-01 AC4: only boxes from the 3 months before count (not the box itself or later ones)');

-- SUP-02 AC1/AC3: courier and price per product per month, weighted by units, with the reasons given
select expect((select count(*) = 3 and bool_and(price = 260) from v_supplier_product_months where product_name = 'Sup ENO'), 'SUP-02 AC3: price shown alongside, each month');
select expect((select courier = 105 and units = 100 from v_supplier_product_months where product_name = 'Sup ENO' and month = '2027-03-01')
          and (select courier = 110 and units = 120 and reasons = 'Heavier box mix this month' from v_supplier_product_months where product_name = 'Sup ENO' and month = '2027-04-01'),
              'SUP-02 AC1: ₹105 in March, ₹110 in April with its reason');

-- SUP-03 AC1: the India team uploads the courier's bill (₹15,000) covering S2 and S3
select test_as(tanvi());
insert into courier_invoices (vendor_id, courier, invoice_no, invoice_date, amount, currency, storage_path, file_name)
select id, 'DHL', 'CI-1', '2027-04-05', 15000, 'INR', 'courier/CI-1.pdf', 'CI-1.pdf' from vendors where name = 'Peace Enterprises';
insert into courier_invoice_boxes (invoice_id, shipment_id) select ci.id, s.id from courier_invoices ci, shipments s where ci.invoice_no = 'CI-1' and s.box_no in ('S2', 'S3');
select expect((select boxes = 2 and uploaded_by_name = 'Tanvi' from v_courier_invoices where invoice_no = 'CI-1'), 'SUP-03 AC1: one bill, two boxes, who uploaded it');
select expect((select count(*) = 0 from v_courier_invoice_check), 'SUP-03 AC2: the India team does not see bill vs charged');
select expect_error($$delete from courier_invoices where invoice_no = 'CI-1' returning 1/0$$, '%');
select expect((select count(*) = 1 from courier_invoices where invoice_no = 'CI-1'), 'SUP-03: only an admin deletes a courier invoice');

-- SUP-03 AC2: charged on S2 + S3 = ₹6,600 + ₹8,600 = ₹15,200 against a bill of ₹15,000 → ₹200 more charged
select test_as(clayton());
select expect((select charged = 15200 and difference = 200 and difference_pct = 1.3 and weight_kg = 43 and weight_assumed from v_courier_invoice_check where invoice_no = 'CI-1'),
              'SUP-03 AC2: bill ₹15,000, charged ₹15,200: ₹200 (1.3%) more; S3''s weight assumed');

-- SUP-03 AC3: no courier invoice 14 days after it was sent, only for boxes from the start date
update settings set value = '"2027-05-01"' where key = 'courier_invoice_from';
select refresh_courier_invoice_flags('2027-06-20');
select expect((select count(*) = 1 from flags f join shipments s on s.id = f.entity_id where f.rule = 'no_courier_invoice' and f.status = 'open' and s.box_no = 'S4'),
              'SUP-03 AC3: S4 (sent 1 June) has no courier invoice on 20 June');
select expect((select assigned_to = tanvi() from cases c join shipments s on s.id = c.entity_id where c.rule = 'no_courier_invoice' and s.box_no = 'S4'),
              'SUP-03 AC3: a case for the person who entered the box');
select refresh_courier_invoice_flag((select id from shipments where box_no = 'S1'), '2027-06-20');
select expect((select count(*) = 0 from flags f join shipments s on s.id = f.entity_id where f.rule = 'no_courier_invoice' and s.box_no = 'S1'),
              'SUP-03 AC3: boxes sent before the start date are not checked');
select refresh_courier_invoice_flag((select id from shipments where box_no = 'S4'), '2027-06-10');
select expect((select count(*) = 0 from flags f join shipments s on s.id = f.entity_id where f.rule = 'no_courier_invoice' and f.status = 'open' and s.box_no = 'S4'),
              'SUP-03 AC3: not before 14 days');
select refresh_courier_invoice_flag((select id from shipments where box_no = 'S4'), '2027-06-20');
insert into courier_invoices (vendor_id, invoice_no, invoice_date, amount, currency) select id, 'CI-2', '2027-06-22', 5000, 'INR' from vendors where name = 'Peace Enterprises';
insert into courier_invoice_boxes (invoice_id, shipment_id) select ci.id, s.id from courier_invoices ci, shipments s where ci.invoice_no = 'CI-2' and s.box_no = 'S4';
select expect((select count(*) = 0 from flags f join shipments s on s.id = f.entity_id where f.rule = 'no_courier_invoice' and f.status = 'open' and s.box_no = 'S4'),
              'SUP-03 AC3: the warning clears when the bill is added');
update settings set value = '"2027-01-01"' where key = 'courier_invoice_from';

-- SUP-03 AC4: change history
update courier_invoices set amount = 14900 where invoice_no = 'CI-1';
select expect((select count(*) >= 2 from audit_log where table_name = 'courier_invoices') and (select count(*) >= 3 from audit_log where table_name = 'courier_invoice_boxes'),
              'SUP-03 AC4: courier invoices and the boxes they cover are in the Audit log');

reset role;
