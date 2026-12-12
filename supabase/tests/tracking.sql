-- SHP-15: live tracking results are written only by the server (service key); everyone who can see a box can read them.
reset role; select test_as(null);
insert into shipments (period_month, company_code, box_no, tracking_no, destination, created_on) values ('2026-11-01', 'CMR', 'TRK1', 'AB123456789GB', 'home', '2026-11-20');

set role service_role;
select store_tracking(jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'TRK1'), 'tracking_no', 'AB123456789GB',
  'carrier', 'Royal Mail', 'status', 'delivered', 'status_text', 'Delivered', 'last_event', 'Delivered', 'last_location', 'MILTON KEYNES',
  'last_event_at', '2026-12-12T10:41:00Z', 'delivered_at', '2026-12-12T10:41:00Z', 'events', '[{"description":"Delivered"}]'::jsonb, 'error', null)));
reset role;
select expect((select carrier = 'Royal Mail' and status = 'delivered' and checked_at is not null and registered_at is not null from shipment_tracking
  where shipment_id = (select id from shipments where box_no = 'TRK1')), 'SHP-15 AC1: the server stores the carrier and status');

-- a second refresh keeps when it was first registered
set role service_role;
select store_tracking(jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'TRK1'), 'tracking_no', 'AB123456789GB', 'status', 'delivered')));
reset role;
select expect((select count(*) = 1 from shipment_tracking where shipment_id = (select id from shipments where box_no = 'TRK1')), 'SHP-15: one tracking row per box');

-- a result for a tracking number the box no longer has is ignored
set role service_role;
select store_tracking(jsonb_build_array(jsonb_build_object('shipment_id', (select id from shipments where box_no = 'TRK1'), 'tracking_no', 'OLD999', 'status', 'in_transit')));
reset role;
select expect((select status = 'delivered' from shipment_tracking where shipment_id = (select id from shipments where box_no = 'TRK1')), 'SHP-15: a stale answer for an old number is ignored');

-- everyone who can see the box reads it; nobody writes it from the app
set role authenticated;
select test_as(dee());
select expect((select count(*) = 1 from shipment_tracking where shipment_id = (select id from shipments where box_no = 'TRK1')), 'SHP-15 AC5: readable by an active user');
select expect_error($$select store_tracking('[]'::jsonb)$$, '%permission denied%');
select expect_error($$insert into shipment_tracking (shipment_id, tracking_no, status) values ((select id from shipments where box_no = 'TRK1'), 'X', 'delivered')$$, '%permission denied%');
select test_as(clayton());
select expect_error($$update shipment_tracking set status = 'in_transit'$$, '%permission denied%');

-- changing the tracking number starts again
reset role; select test_as(null);
update shipments set tracking_no = 'JD0002251234567890' where box_no = 'TRK1';
select expect((select count(*) = 0 from shipment_tracking where shipment_id = (select id from shipments where box_no = 'TRK1')), 'SHP-15 AC2: a new tracking number clears the old result');
delete from shipments where box_no = 'TRK1';
