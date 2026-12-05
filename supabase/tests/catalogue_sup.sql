-- SUP-13 the supplier catalogue (7 Dec 2026). Runs after supbox.sql.
set role authenticated;

-- SUP-13 AC1: every supplier has a supplier ID, in the order they were added; new ones carry on; the ID never changes
select test_as(tanvi());
select expect((select bool_and(code ~ '^SUP[0-9]{4}$') and count(distinct code) = count(*) from vendors), 'SUP-13 AC1: every supplier has its own SUP code');
select expect((select code = 'SUP0001' from vendors order by id limit 1), 'SUP-13 AC1: the first supplier is SUP0001');
-- SUP-13 AC1/AC2: types include manufacturer and courier; the India team adds a supplier with all its details
insert into vendors (name, kind, country, default_currency) values ('Krystal Couriers', 'courier', 'IN', 'INR');
insert into vendors (name, kind, country, default_currency, contact_name, phone, email, website, address, city, postcode, tax_no, company_no,
                     specialities, lead_time_days, payment_terms, min_order, courier_vendor_id)
select 'Sun Pharma Works', 'manufacturer', 'IN', 'INR', 'Mr Shah', '+91 98200 00000', 'sales@sunpharma.example', 'sunpharma.example',
       '12 MIDC Road', 'Mumbai', '400093', '27AAAAA0000A1Z5', 'U24230MH2001', 'Antacids, oral care', 21, '50% advance, 50% on dispatch', '500 units', id
  from vendors where name = 'Krystal Couriers';
select expect((select code = (select 'SUP' || lpad((max(substr(code, 4)::int))::text, 4, '0') from vendors) and kind = 'manufacturer' and lead_time_days = 21
                      and specialities = 'Antacids, oral care' and city = 'Mumbai' and courier_vendor_id = (select id from vendors where name = 'Krystal Couriers')
                 from vendors where name = 'Sun Pharma Works'), 'SUP-13 AC1/AC2: added with its details and the next supplier ID');
select expect((select kind = 'courier' from vendors where name = 'Krystal Couriers'), 'SUP-13 AC1: a courier is a supplier type');
-- SUP-13 AC2: sensible values only
select expect_error($$insert into vendors (name, lead_time_days) values ('Slow Ltd', 400)$$, '%lead_time_days%');
select expect_error($$insert into vendors (name, email) values ('Bad Mail Ltd', 'not an email')$$, '%email%');
-- SUP-13 AC6: only an admin edits; the ID can't be changed; a supplier can't be its own courier
update vendors set lead_time_days = 5 where name = 'Sun Pharma Works';
select expect((select lead_time_days = 21 from vendors where name = 'Sun Pharma Works'), 'SUP-13 AC6: the India team can''t edit a supplier''s details');
select test_as(clayton());
update vendors set lead_time_days = 14, code = 'SUP9999' where name = 'Sun Pharma Works';
select expect((select lead_time_days = 14 and code <> 'SUP9999' from vendors where name = 'Sun Pharma Works'), 'SUP-13 AC6: an admin edits; the supplier ID stays');
select expect_error($$update vendors set courier_vendor_id = id where name = 'Krystal Couriers'$$, '%its own courier%');
select expect((select count(*) >= 2 from audit_log where table_name = 'vendors' and new_data ->> 'name' = 'Sun Pharma Works'), 'SUP-13 AC6: changes are in the Audit log');

-- SUP-13 AC3: paperwork: the India team uploads; a viewer can't; only an admin deletes; expiry is shown
select test_as(tanvi());
insert into supplier_documents (vendor_id, doc_type, title, valid_until, storage_path, file_name)
select id, 'rate_card', 'Krystal rate card 2027', london_today() + 10, 'suppliers/x/rate.pdf', 'rate.pdf' from vendors where name = 'Krystal Couriers';
insert into supplier_documents (vendor_id, doc_type, title, valid_until, storage_path, file_name)
select id, 'certificate', 'Drug licence', london_today() - 1, 'suppliers/x/licence.pdf', 'licence.pdf' from vendors where name = 'Sun Pharma Works';
insert into supplier_documents (vendor_id, doc_type, title, storage_path) select id, 'contract', 'Supply agreement', 'suppliers/x/contract.pdf' from vendors where name = 'Sun Pharma Works';
select expect((select string_agg(title || ':' || coalesce(expiry, '-') || ':' || uploaded_by_name, ',' order by id) from v_supplier_documents where storage_path like 'suppliers/x/%')
              = 'Krystal rate card 2027:expiring:Tanvi,Drug licence:expired:Tanvi,Supply agreement:-:Tanvi', 'SUP-13 AC3: documents with who uploaded them and expiry');
select expect_error($$insert into supplier_documents (vendor_id, doc_type, title, storage_path) values ((select id from vendors limit 1), 'passport', 'x', 'suppliers/x/p.pdf')$$, '%doc_type%');
delete from supplier_documents where title = 'Supply agreement';
select expect((select count(*) = 1 from supplier_documents where title = 'Supply agreement'), 'SUP-13 AC3: the India team can''t delete a document');
select test_as('00000000-0000-0000-0000-00000000000c');
select expect_error($$insert into supplier_documents (vendor_id, doc_type, title, storage_path) values ((select id from vendors limit 1), 'other', 'x', 'suppliers/x/v.pdf')$$, '%row-level security%');
select test_as(clayton());
delete from supplier_documents where title = 'Supply agreement';
select expect((select count(*) = 0 from supplier_documents where title = 'Supply agreement'), 'SUP-13 AC3: an admin deletes a document');
select expect((select count(*) >= 4 from audit_log where table_name = 'supplier_documents'), 'SUP-13 AC3: uploads and deletions are in the Audit log');

-- SUP-13 AC4: what we buy from a supplier: each product with its last price, courier and date
select expect((select last_price = 260 and last_courier = 110 and units >= 50 and currency = 'INR'
                 from v_supplier_products where vendor_id = (select id from vendors where name = 'Peace Enterprises')
                  and product_id = (select id from products where name = 'Sup ENO')), 'SUP-13 AC4: products bought from the supplier, with the last price and courier');

reset role;
