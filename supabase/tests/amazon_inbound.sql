-- SHP-06: FBA box status and receipts from Amazon Seller Central. Runs after fx_checks.sql.
-- The server stores Amazon's answers with the service key (here: no logged-in user, like the server).
reset role; select test_as(null);
insert into periods (month) values ('2028-04-01') on conflict do nothing;
insert into products (name) values ('SHP06 Soap'), ('SHP06 Cream');
insert into listings (product_id, company_code, channel, fnsku, sku)
select id, 'CMR', 'FBA', 'X00SOAP001', 'CMR-SOAP' from products where name = 'SHP06 Soap';
insert into listings (product_id, company_code, channel, fnsku, sku)
select id, 'CMR', 'FBA', 'X00CREAM01', 'CMR-CREAM' from products where name = 'SHP06 Cream';
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_date, invoice_no)
select '2028-04-01', p.id, 'CMR', v.id, case p.name when 'SHP06 Soap' then 30 else 15 end, 100, 10, '2028-04-02', 'SHP06'
  from products p, vendors v where p.name in ('SHP06 Soap', 'SHP06 Cream') and v.name = 'Peace Enterprises';
insert into shipments (period_month, company_code, channel, amazon_shipment_id, created_on, destination, tracking_no)
values ('2028-04-01', 'CMR', 'FBA', 'FBA15MRYZWHR', '2028-04-03', 'amazon', 'TRK-SHP06');
insert into shipment_items (shipment_id, purchase_line_id, qty)
select s.id, pl.id, pl.qty from shipments s, purchase_lines pl where s.amazon_shipment_id = 'FBA15MRYZWHR' and pl.invoice_no = 'SHP06';

-- only the server may store Amazon's answers
set role authenticated; select test_as(clayton());
select expect_error($$select store_amazon_inbound('CMR', '[]')$$, '%permission denied%');
reset role; select test_as(null);

-- SHP-06 AC1: Amazon says Receiving: the box shows it, with the time it was checked
select store_amazon_inbound('CMR', '[{"amazon_shipment_id": "fba15mryzwhr", "status": "RECEIVING", "fulfilment_centre": "LTN4",
  "items": [{"sku": "CMR-SOAP", "fnsku": "X00SOAP001", "shipped": 30, "received": 12},
            {"sku": "CMR-CREAM", "fnsku": "X00CREAM01", "shipped": 15, "received": 0}]}]');
select expect((select amazon_status = 'RECEIVING' and units_shipped = 45 and units_received = 12 and checked_at > now() - interval '1 minute'
                 from amazon_inbound a join shipments s on s.id = a.shipment_id where s.amazon_shipment_id = 'FBA15MRYZWHR'),
              'SHP-06 AC1: the box shows Receiving from Amazon with when it was checked');
select expect((select status = 'in_transit' from shipments where amazon_shipment_id = 'FBA15MRYZWHR'), 'SHP-06 AC1: still on its way until Amazon closes it');
select expect((select count(*) = 0 from flags where rule = 'amazon_units_mismatch' and status <> 'resolved'), 'SHP-06 AC3: 45 sent, 45 on Amazon: no warning');

-- logged-in users can read it
set role authenticated; select test_as(tanvi());
select expect((select count(*) = 1 from amazon_inbound a join shipments s on s.id = a.shipment_id where s.amazon_shipment_id = 'FBA15MRYZWHR'), 'SHP-06: everyone sees Amazon''s status');
reset role; select test_as(null);

-- SHP-06 AC2: Amazon closes it with 45 shipped and 43 received: the receipt fills in 43 received, 2 short, from Amazon
select store_amazon_inbound('CMR', '[{"amazon_shipment_id": "FBA15MRYZWHR", "status": "CLOSED",
  "items": [{"sku": "CMR-SOAP", "fnsku": "X00SOAP001", "shipped": 30, "received": 28},
            {"sku": "CMR-CREAM", "fnsku": "X00CREAM01", "shipped": 15, "received": 15}]}]');
select expect((select status = 'received_partial' and received_by = 'Amazon' and received_on = current_date from shipments where amazon_shipment_id = 'FBA15MRYZWHR'),
              'SHP-06 AC2: the box is received, part short, by Amazon');
select expect((select sum(i.qty - i.short_qty) = 43 and sum(i.short_qty) = 2 and bool_and(i.amazon_received is not null)
                 from shipment_items i join shipments s on s.id = i.shipment_id where s.amazon_shipment_id = 'FBA15MRYZWHR'),
              'SHP-06 AC2: 43 received and 2 short, marked from Amazon');
select expect((select received_by_amazon from amazon_inbound a join shipments s on s.id = a.shipment_id where s.amazon_shipment_id = 'FBA15MRYZWHR'),
              'SHP-06 AC2: the receipt is marked from Amazon');
-- data entry only adds the remark
set role authenticated; select test_as(tanvi());
update purchase_lines set remarks = 'Amazon lost 2 soaps' where invoice_no = 'SHP06' and product_id = (select id from products where name = 'SHP06 Soap');
reset role; select test_as(null);
-- a later check doesn't receive it twice or change the counts
select store_amazon_inbound('CMR', '[{"amazon_shipment_id": "FBA15MRYZWHR", "status": "CLOSED",
  "items": [{"sku": "CMR-SOAP", "fnsku": "X00SOAP001", "shipped": 30, "received": 28},
            {"sku": "CMR-CREAM", "fnsku": "X00CREAM01", "shipped": 15, "received": 15}]}]');
select expect((select sum(short_qty) = 2 from shipment_items i join shipments s on s.id = i.shipment_id where s.amazon_shipment_id = 'FBA15MRYZWHR'),
              'SHP-06 AC2: checking again changes nothing');

-- SHP-06 AC3: CIMS has 45 units but Amazon shows 40 shipped: a warning, and nothing is received automatically
insert into shipments (period_month, company_code, channel, amazon_shipment_id, created_on, destination, tracking_no)
values ('2028-04-01', 'CMR', 'FBA', 'FBA15MISMATCH', '2028-04-03', 'amazon', 'TRK-SHP06B');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_date, invoice_no)
select '2028-04-01', p.id, 'CMR', v.id, 45, 100, 10, '2028-04-02', 'SHP06B' from products p, vendors v where p.name = 'SHP06 Soap' and v.name = 'Peace Enterprises';
insert into shipment_items (shipment_id, purchase_line_id, qty)
select s.id, pl.id, 45 from shipments s, purchase_lines pl where s.amazon_shipment_id = 'FBA15MISMATCH' and pl.invoice_no = 'SHP06B';
select store_amazon_inbound('CMR', '[{"amazon_shipment_id": "FBA15MISMATCH", "status": "CLOSED",
  "items": [{"sku": "CMR-SOAP", "fnsku": "X00SOAP001", "shipped": 40, "received": 40}]}]');
select expect((select count(*) = 1 from flags f join shipments s on s.id = f.entity_id
                where f.rule = 'amazon_units_mismatch' and f.entity_type = 'shipments' and s.amazon_shipment_id = 'FBA15MISMATCH'
                  and f.severity = 'warning' and f.status <> 'resolved' and f.message like 'Units sent don''t match Amazon%45 units in CIMS, 40 on Amazon%'),
              'SHP-06 AC3: "Units sent don''t match Amazon" is raised');
select expect((select status = 'in_transit' from shipments where amazon_shipment_id = 'FBA15MISMATCH'), 'SHP-06 AC3: not received automatically');
-- fixing the box clears it
update shipment_items set qty = 40 where shipment_id = (select id from shipments where amazon_shipment_id = 'FBA15MISMATCH');
select store_amazon_inbound('CMR', '[{"amazon_shipment_id": "FBA15MISMATCH", "status": "WORKING",
  "items": [{"sku": "CMR-SOAP", "fnsku": "X00SOAP001", "shipped": 40, "received": 0}]}]');
select expect((select count(*) = 0 from flags f join shipments s on s.id = f.entity_id
                where f.rule = 'amazon_units_mismatch' and s.amazon_shipment_id = 'FBA15MISMATCH' and f.status <> 'resolved'),
              'SHP-06 AC3: the warning clears when the units match');

-- SHP-06 AC4: Amazon can't be reached for 24 hours: an info flag; the box keeps its last update; manual receiving works
select store_amazon_inbound('CMR', null, 'Amazon answered 503');
select expect((select count(*) = 0 from flags where rule = 'amazon_unreachable' and status <> 'resolved'), 'SHP-06 AC4: no flag before 24 hours');
update amazon_connections set last_ok_at = now() - interval '25 hours' where company_code = 'CMR';
select store_amazon_inbound('CMR', null, 'Amazon answered 503');
select expect((select count(*) = 1 from flags where rule = 'amazon_unreachable' and severity = 'info' and company_code = 'CMR' and status <> 'resolved'),
              'SHP-06 AC4: an info flag after 24 hours');
select expect((select amazon_status = 'WORKING' from amazon_inbound a join shipments s on s.id = a.shipment_id where s.amazon_shipment_id = 'FBA15MISMATCH'),
              'SHP-06 AC4: the box keeps its last update');
set role authenticated; select test_as(tanvi());
update shipments set status = 'received', received_on = '2028-04-20' where amazon_shipment_id = 'FBA15MISMATCH';
select expect((select status = 'received' from shipments where amazon_shipment_id = 'FBA15MISMATCH'), 'SHP-06 AC4: manual receiving still works');
reset role; select test_as(null);
select store_amazon_inbound('CMR', '[]');
select expect((select count(*) = 0 from flags where rule = 'amazon_unreachable' and status <> 'resolved'), 'SHP-06 AC4: the flag clears when Amazon answers');

-- SHP-06 AC5 (server side): a company with no key is never asked, so its boxes have no Amazon row and are received by hand
select expect((select count(*) = 0 from amazon_inbound where company_code = 'ARC'), 'SHP-06 AC5: ARC is not connected');

-- SHP-17 AC5: once entered, only the super admin changes the Amazon shipment ID; anyone who edits boxes adds a blank one
insert into shipments (period_month, company_code, channel, created_on, destination, amazon_shipment_id, tracking_no)
values ('2028-04-01', 'CMR', 'FBA', '2028-04-03', 'amazon', 'FBA15LOCKED1', 'TRK-SHP17');
insert into shipments (period_month, company_code, channel, created_on, destination, box_no, tracking_no)
values ('2028-04-01', 'CMR', 'FBA', '2028-04-03', 'home', 'SHP17-BLANK', 'TRK-SHP17B');
set role authenticated; select test_as(tanvi());
update shipments set amazon_shipment_id = 'FBA15ADDED01' where box_no = 'SHP17-BLANK';
select expect((select amazon_shipment_id = 'FBA15ADDED01' from shipments where box_no = 'SHP17-BLANK'), 'SHP-17 AC5: data entry adds a missing Amazon shipment ID');
select expect_error($$update shipments set amazon_shipment_id = 'FBA15CHANGED' where amazon_shipment_id = 'FBA15LOCKED1'$$, '%Only the super admin can change the Amazon shipment ID%');
select expect_error($$update shipments set amazon_shipment_id = null where amazon_shipment_id = 'FBA15LOCKED1'$$, '%Only the super admin%');
select test_as(clayton());
select expect_error($$update shipments set amazon_shipment_id = 'FBA15CHANGED' where amazon_shipment_id = 'FBA15LOCKED1'$$, '%Only the super admin%');
update shipments set notes = 'other details still change' where amazon_shipment_id = 'FBA15LOCKED1';
select test_as('00000000-0000-0000-0000-0000000000b5');
update shipments set amazon_shipment_id = 'FBA15CHANGED' where amazon_shipment_id = 'FBA15LOCKED1';
select expect((select count(*) = 1 from shipments where amazon_shipment_id = 'FBA15CHANGED'), 'SHP-17 AC5: the super admin changes it');
reset role; select test_as(null);

-- a box whose FBA ID changes is looked up afresh
update shipments set amazon_shipment_id = 'FBA15MISMATCX' where amazon_shipment_id = 'FBA15MISMATCH';
select expect((select count(*) = 0 from amazon_inbound a join shipments s on s.id = a.shipment_id where s.amazon_shipment_id = 'FBA15MISMATCX'),
              'SHP-06: a new FBA ID starts again');
