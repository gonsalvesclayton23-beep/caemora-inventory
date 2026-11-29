-- DSP-01..DSP-03 and INV-F1. Runs after inventory.sql.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'dispatch@example.test');
update profiles set role = 'dispatch', active = true, full_name = 'Dee' where id = '00000000-0000-0000-0000-0000000000f1';
create or replace function dee() returns uuid language sql as $$ select '00000000-0000-0000-0000-0000000000f1'::uuid $$;
grant execute on function dee() to authenticated;
set role authenticated;

-- DSP-01: a Dispatch login enters the day's MFN orders (one total), with who and when; corrections are kept
select test_as(dee());
insert into daily_dispatch (day, orders, units, note) values ('2026-11-27', 140, 150, null);
select expect((select orders = 140 and entered_by = dee() and entered_at > now() - interval '1 minute' from daily_dispatch where day = '2026-11-27'), 'DSP-01 AC1: saved with who and when');
update daily_dispatch set orders = 142, note = 'two late labels' where day = '2026-11-27';
select expect((select orders = 142 and updated_by = dee() from daily_dispatch where day = '2026-11-27'), 'DSP-01: corrected by the Dispatch login');
select expect_error($$insert into daily_dispatch (day, orders, units) values ('2026-11-26', -3, 0)$$, '%daily_dispatch_orders_check%');
select expect_error($$insert into daily_dispatch (day, orders, units) values ('2026-11-27', 1, 1)$$, '%duplicate%');
-- a Dispatch login can do nothing else
select expect_error($$insert into products (name) values ('Dispatch test')$$, '%row-level security%');
select expect((select count(*) from cases) = 0 and (select count(*) from flags) = 0, 'DSP: a Dispatch login sees no cases or flags');
select expect_error($$insert into losses (occurred_on, type, company_code, product_id, qty, unit_cost_gbp) select '2026-11-27', 'expired', 'CMR', id, 1, 1 from products limit 1$$, '%row-level security%');
-- the India team and admins can enter too; a viewer cannot
select test_as(tanvi());
insert into daily_dispatch (day, orders, units) values ('2026-11-25', 120, 120);
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$insert into daily_dispatch (day, orders, units) values ('2026-11-24', 1, 1)$$, '%row-level security%');
select test_as(clayton());
select expect((select count(*) from v_audit_log where table_name = 'daily_dispatch' and action = 'UPDATE' and changed_by_name = 'Dee') = 1, 'DSP-01: corrections in the Audit log');

-- DSP-03: a missed dispatch day is flagged the next day and clears once entered (dispatch days are a setting)
update settings set value = '"2026-11-23"' where key = 'dispatch_tracking_from';
select refresh_dispatch_flags('2026-11-28');   -- Sat: missed 23, 24, 26 (25 and 27 entered)
select expect((select string_agg(message, ' | ' order by entity_id) from flags where rule = 'dispatch_not_entered' and status = 'open')
              = 'Daily dispatch not entered: Monday 23 Nov 2026 | Daily dispatch not entered: Tuesday 24 Nov 2026 | Daily dispatch not entered: Thursday 26 Nov 2026', 'DSP-03 AC1: missed days flagged');
insert into daily_dispatch (day, orders, units) values ('2026-11-26', 133, 133);
select expect((select count(*) from flags where rule = 'dispatch_not_entered' and status = 'open' and entity_id = 20261126) = 0, 'DSP-03 AC2: entering it clears the flag');
update settings set value = '"1,3,5"' where key = 'dispatch_days';
select refresh_dispatch_flags('2026-11-28');
select expect((select string_agg(entity_id::text, ',' order by entity_id) from flags where rule = 'dispatch_not_entered' and status = 'open') = '20261123', 'DSP-03: follows the dispatch-day setting');

-- INV-F1 AC3: purchases entered from now on without an invoice file are flagged, with a case for whoever entered them
-- (the earlier test files ran with the checks starting far in the future, so their purchases are "from before")
reset role;
update settings set value = to_jsonb(now() - interval '1 second') where key = 'purchase_checks_from';
set role authenticated;
select test_as(tanvi());
insert into products (name) values ('Invoice file test product');
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2026-11-01', p.id, 'GOE', v.id, 10, 100, 10, 'PE-INVF', '2026-11-28' from products p, vendors v where p.name = 'Invoice file test product' and v.name = 'Peace Enterprises';
select test_as(clayton());
select expect((select count(*) from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'missing_invoice_file' and f.status = 'open' and pl.invoice_no = 'PE-INVF'
                and f.message = 'No invoice attached: PE-INVF (Peace Enterprises)') = 1, 'INV-F1 AC3: flagged');
select expect((select count(*) from cases c join purchase_lines pl on pl.id = c.entity_id where c.rule = 'missing_invoice_file' and pl.invoice_no = 'PE-INVF' and c.assigned_to = tanvi()) = 1, 'INV-F1 AC3: a case for whoever entered it');
select expect(not exists (select 1 from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'missing_invoice_file' and pl.created_at < (select (value #>> '{}')::timestamptz from settings where key = 'purchase_checks_from')),
              'INV-F1: purchases entered before now are not flagged');
-- INV-F1 AC2: one upload covers every line on that invoice, and the flag clears by itself
insert into invoice_files (company_code, vendor_id, invoice_no, invoice_date, storage_path, file_name)
select 'GOE', id, 'pe-invf ', '2026-11-28', 'GOE/2026/11/pe-invf.pdf', 'pe-invf.pdf' from vendors where name = 'Peace Enterprises';
select expect((select count(*) from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'missing_invoice_file' and f.status = 'open' and pl.invoice_no = 'PE-INVF') = 0, 'INV-F1 AC2: attached: flag cleared');
select expect((select status = 'resolved' and resolution = 'fix' from cases c join purchase_lines pl on pl.id = c.entity_id where c.rule = 'missing_invoice_file' and pl.invoice_no = 'PE-INVF'), 'INV-F1: case resolved by fix');

-- "Not in a shipment after 14 days" (setting), for purchases entered from now on
select refresh_shipment_link_flags('2026-12-12');   -- 14 days after 28 Nov
select expect((select count(*) from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'not_in_shipment' and f.status = 'open' and pl.invoice_no = 'PE-INVF') = 0, 'not yet at 14 days');
select refresh_shipment_link_flags('2026-12-13');
select expect((select count(*) from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'not_in_shipment' and f.status = 'open' and pl.invoice_no = 'PE-INVF'
                and f.message = 'Not in a shipment after 14 days: Invoice file test product, PE-INVF') = 1, 'after 14 days: flagged');
select put_in_box(jsonb_build_array(jsonb_build_object('line_id', (select id from purchase_lines where invoice_no = 'PE-INVF'), 'qty', 10)), null,
                  jsonb_build_object('company_code', 'GOE', 'box_no', 'INVF-BOX', 'created_on', '2026-11-30'));
select expect((select count(*) from flags f join purchase_lines pl on pl.id = f.entity_id where f.rule = 'not_in_shipment' and f.status = 'open' and pl.invoice_no = 'PE-INVF') = 0, 'boxed: cleared');
reset role;
select test_as(null);

-- DSP-04: units alongside orders
reset role;
delete from daily_dispatch where day between '2026-12-10' and '2026-12-12';
set role authenticated;
select test_as(dee());
insert into daily_dispatch (day, orders, units) values ('2026-12-10', 50, 72);
select expect((select units = 72 and entered_by = dee() from daily_dispatch where day = '2026-12-10'), 'DSP-04 AC1: units saved with who and when');
select expect_error($$insert into daily_dispatch (day, orders) values ('2026-12-11', 5)$$, '%daily_dispatch_units_required%');
select expect_error($$insert into daily_dispatch (day, orders, units) values ('2026-12-11', 50, 49)$$, '%daily_dispatch_units_check%');
update daily_dispatch set units = 75 where day = '2026-12-10';
reset role;
select expect((select (old_data ->> 'units')::int = 72 and (new_data ->> 'units')::int = 75 and changed_by = dee()
                 from audit_log where table_name = 'daily_dispatch' and action = 'UPDATE' order by id desc limit 1), 'DSP-04 AC7: a units correction keeps old and new, with who');
set role authenticated;
select expect((select units from v_daily_dispatch where day = '2026-12-10') = 75, 'DSP-04: units in the view');
-- a day entered before units existed (no units) is kept as it is; correcting it needs the units
reset role;
alter table daily_dispatch drop constraint daily_dispatch_units_required;
insert into daily_dispatch (day, orders) values ('2026-12-12', 9);
alter table daily_dispatch add constraint daily_dispatch_units_required check (units is not null) not valid;
set role authenticated;
select test_as(dee());
select expect((select units is null and orders = 9 from v_daily_dispatch where day = '2026-12-12'), 'DSP-04 AC3: an older day without units is kept');
select expect_error($$update daily_dispatch set orders = 10 where day = '2026-12-12'$$, '%daily_dispatch_units_required%');
update daily_dispatch set orders = 10, units = 14 where day = '2026-12-12';
select expect((select units = 14 from daily_dispatch where day = '2026-12-12'), 'DSP-04: an older day is corrected with its units');
reset role;
