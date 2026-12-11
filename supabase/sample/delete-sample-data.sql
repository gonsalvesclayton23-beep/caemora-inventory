-- =====================================================================================================================
-- CIMS SAMPLE DATA: DELETE (run before go-live, or whenever you want the sample data gone)
-- Paste the whole file into the Supabase SQL editor and press Run.
--
-- Removes exactly the rows load-sample-data.sql added (they are listed in sample_rows), plus anything attached to them
-- since: cases, flags, stock movements, counts, payment links and audit entries about those rows. Nothing you entered
-- yourself is touched. A payment you recorded against a sample box is kept, but no longer linked to it (it shows as
-- "Not matched" on Reconciliation).
-- =====================================================================================================================
begin;

do $$ begin
  if to_regclass('public.sample_rows') is null then
    raise exception 'No sample data is loaded (the table sample_rows does not exist). Nothing to delete.';
  end if;
end $$;

alter table shipment_items disable trigger user;  alter table purchase_lines disable trigger user;
alter table shipments disable trigger user;       alter table payment_allocations disable trigger user;
alter table receipt_counts disable trigger user;  alter table stock_credits disable trigger user;
alter table stock_events disable trigger user;    alter table cases disable trigger user;
alter table case_events disable trigger user;     alter table flags disable trigger user;
alter table returns disable trigger user;         alter table return_parts disable trigger user;
alter table losses disable trigger user;          alter table loss_reimbursements disable trigger user;
alter table margin_products disable trigger user; alter table margin_lines disable trigger user;
alter table company_sales disable trigger user;

create temp table _s on commit drop as select * from sample_rows;
-- losses raised later from a sample return, box or return part count as sample too
insert into _s select 'losses', id from losses
  where (return_id in (select id from _s where tbl = 'returns') or shipment_id in (select id from _s where tbl = 'shipments')
         or shipment_item_id in (select id from _s where tbl = 'shipment_items') or return_part_id in (select id from _s where tbl = 'return_parts'))
    and id not in (select id from _s where tbl = 'losses');
insert into _s select 'return_parts', id from return_parts
  where return_id in (select id from _s where tbl = 'returns') and id not in (select id from _s where tbl = 'return_parts');
insert into _s select 'shipment_items', id from shipment_items
  where (shipment_id in (select id from _s where tbl = 'shipments') or purchase_line_id in (select id from _s where tbl = 'purchase_lines'))
    and id not in (select id from _s where tbl = 'shipment_items');

-- cases and flags about sample rows
delete from case_events where case_id in (select c.id from cases c join _s on _s.tbl = c.entity_type and _s.id = c.entity_id);
with d as (delete from cases c using _s where _s.tbl = c.entity_type and _s.id = c.entity_id returning c.id) insert into _s select 'cases', id from d;
with d as (delete from flags f using _s where _s.tbl = f.entity_type and _s.id = f.entity_id returning f.id) insert into _s select 'flags', id from d;

-- purchases and boxes
delete from payment_allocations where purchase_line_id in (select id from _s where tbl = 'purchase_lines')
                                   or shipment_id in (select id from _s where tbl = 'shipments');
delete from courier_invoice_boxes where shipment_id in (select id from _s where tbl = 'shipments');
with d as (delete from stock_events where shipment_id in (select id from _s where tbl = 'shipments')
                            or shipment_item_id in (select id from _s where tbl = 'shipment_items')
                            or return_id in (select id from _s where tbl = 'returns')
                            or return_part_id in (select id from _s where tbl = 'return_parts') returning id)
insert into _s select 'stock_events', id from d;
delete from receipt_counts where item_id in (select id from _s where tbl = 'shipment_items') or shipment_id in (select id from _s where tbl = 'shipments');
delete from stock_credits where shipment_item_id in (select id from _s where tbl = 'shipment_items');
delete from shipment_deletion_requests where shipment_id in (select id from _s where tbl = 'shipments');

-- refunds and losses, returns
delete from loss_reimbursements where id in (select id from _s where tbl = 'loss_reimbursements')
                                   or loss_id in (select id from _s where tbl = 'losses');
delete from losses where id in (select id from _s where tbl = 'losses');
delete from return_parts where id in (select id from _s where tbl = 'return_parts');
delete from returns where id in (select id from _s where tbl = 'returns');

delete from shipment_items where id in (select id from _s where tbl = 'shipment_items');
delete from purchase_lines where id in (select id from _s where tbl = 'purchase_lines');
delete from shipments where id in (select id from _s where tbl = 'shipments');

-- margins (lines added to your own products, then the products added from the catalogue with all their lines)
delete from margin_lines where id in (select id from _s where tbl = 'margin_lines');
delete from margin_lines where margin_product_id in (select id from _s where tbl = 'margin_products');
delete from margin_products where id in (select id from _s where tbl = 'margin_products');

-- sales
delete from company_sales where id in (select id from _s where tbl = 'company_sales');

-- audit entries about sample rows (made if you edited them while testing)
delete from audit_log a using _s where a.table_name = _s.tbl and a.row_key = _s.id::text;

alter table shipment_items enable trigger user;  alter table purchase_lines enable trigger user;
alter table shipments enable trigger user;       alter table payment_allocations enable trigger user;
alter table receipt_counts enable trigger user;  alter table stock_credits enable trigger user;
alter table stock_events enable trigger user;    alter table cases enable trigger user;
alter table case_events enable trigger user;     alter table flags enable trigger user;
alter table returns enable trigger user;         alter table return_parts enable trigger user;
alter table losses enable trigger user;          alter table loss_reimbursements enable trigger user;
alter table margin_products enable trigger user; alter table margin_lines enable trigger user;
alter table company_sales enable trigger user;

select tbl as "Sample rows deleted", count(*) as rows from _s where tbl not in ('cases', 'flags', 'stock_events') group by tbl order by tbl;
drop table sample_rows;

commit;
