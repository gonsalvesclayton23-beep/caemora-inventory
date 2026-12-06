-- PRD-14: the catalogue loaded from the sheet (12 Dec 2026). Runs last: it switches off every other product.
set role authenticated;
select test_as(tanvi());
-- an existing product with purchase history and a GOE listing, and one that is not in the sheet
insert into products (name) values ('Sheet Pen Old Name'), ('Sheet Not In Sheet');
insert into listings (product_id, company_code, channel, fnsku) select id, 'GOE', 'FBA', 'XSHEET01' from products where name = 'Sheet Pen Old Name';
insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_no, invoice_date)
select '2027-11-01', p.id, 'GOE', v.id, 10, 80, 55, 'SH-1', '2027-11-01' from products p, vendors v where p.name = 'Sheet Pen Old Name' and v.name = 'Peace Enterprises';
select test_as(clayton());
select save_margin_product(jsonb_build_object('product_id', (select id from products where name = 'Sheet Not In Sheet'), 'name', 'Sheet Not In Sheet',
  'product_cost', 10, 'courier_cost', 0, 'fx_rate', 118, 'platforms', jsonb_build_array(jsonb_build_object('channel', 'AMAZON', 'company_code', 'GOE', 'selling_price', 5))));
-- the app can't run the load
select expect_error($$select import_catalogue('GOE', '[]'::jsonb, false)$$, '%permission denied%');

-- the load (the SQL editor: no app user)
reset role;
select test_as(null);
-- an unrelated product the app happened to number CAE-90002 before the sheet came
update products set cae_code = 'CAE-90002' where name = 'Sheet Not In Sheet';
-- its margin line has the same number (as on the live database, where margin lines kept the old IDs)
update margin_products set cae_code = 'CAE-90002' where name = 'Sheet Not In Sheet';
select import_catalogue('GOE', $j$[
  {"cid":"CAE-90001","parent":"Cello Pen","child":"Cello-Gripper 0.5mm - Black -X10","asin":"B07HC859R9","fnsku":"XSHEET01","sku":"CE-123-BLK",
   "product_cost":80,"product_cost_currency":"INR","courier_cost":55,"courier_currency":"INR","fx_rate":118,"selling_price":4.5,"referral_pct":8,"fba_fee":1.67,"promo":0,"tax_pct":0},
  {"cid":"CAE-90002","parent":"Colgate","child":"Sheet Colgate Slim Soft (4)","asin":"BSHEET2A","fnsku":"XSHEET2A","sku":"COL-SLIM-4",
   "product_cost":145,"product_cost_currency":"INR","courier_cost":45,"courier_currency":"INR","fx_rate":118,"selling_price":5.1,"referral_pct":8,"fba_fee":1.52,"promo":0,"tax_pct":0},
  {"cid":"CAE-90002","parent":"Colgate","child":"Sheet Colgate Slim Soft (4)","asin":"BSHEET2B","fnsku":"XSHEET2B","sku":"COL-SLIM-4(2nd)",
   "product_cost":145,"product_cost_currency":"INR","courier_cost":45,"courier_currency":"INR","fx_rate":118,"selling_price":5.1,"referral_pct":8,"fba_fee":1.52,"promo":0,"tax_pct":0},
  {"cid":"CAE-90003","parent":"Coffee Scrub","child":"Sheet Coffee Scrub 130g -X2","asin":"BSHEET3","fnsku":"XSHEET3","sku":"COFFEE15",
   "product_cost":3.24,"product_cost_currency":"GBP","courier_cost":0,"courier_currency":"GBP","fx_rate":118,"selling_price":8.5,"referral_pct":8,"fba_fee":2.56,"promo":0,"tax_pct":0}
]$j$::jsonb, true);

select expect((select cae_code = 'CAE-90001' and parent_name = 'Cello Pen' and name = 'Cello-Gripper 0.5mm - Black -X10' and active
                 from products where id = (select product_id from listings where fnsku = 'XSHEET01')),
              'PRD-14 AC1: an existing product (matched by FNSKU) takes the sheet''s CID, parent and child names');
select expect((select count(*) = 1 from purchase_lines pl join products p on p.id = pl.product_id where p.cae_code = 'CAE-90001' and pl.invoice_no = 'SH-1'),
              'PRD-14 AC1: its purchases stay linked');
select expect((select count(*) = 2 from listings l join products p on p.id = l.product_id where p.cae_code = 'CAE-90002' and l.company_code = 'GOE')
          and (select count(*) = 1 from products where cae_code = 'CAE-90002'),
              'PRD-14 AC2: one CID on two Amazon listings is one product with two listings');
select expect((select sku = 'COL-SLIM-4(2nd)' and asin = 'BSHEET2B' from listings where fnsku = 'XSHEET2B'), 'PRD-14 AC2: ASIN, FNSKU and SKU kept');
select expect((select m.product_cost = 3.24 and m.product_cost_currency = 'GBP' and m.cae_code = 'CAE-90003' and l.selling_price = 8.5 and l.referral_pct = 8 and l.fba_fee = 2.56
                 from margin_products m join margin_lines l on l.margin_product_id = m.id and l.channel = 'AMAZON' join products p on p.id = m.product_id where p.cae_code = 'CAE-90003'),
              'PRD-14 AC3: costs and Amazon fees become the margin line');
select expect((select not active from products where name = 'Sheet Not In Sheet')
          and not exists (select 1 from margin_products where name = 'Sheet Not In Sheet'),
              'PRD-14 AC4: products not in the sheet are switched off (kept) and their margin lines removed');
select expect((select cae_code = 'OLD-CAE-90002' from products where name = 'Sheet Not In Sheet')
          and (select name = 'Sheet Colgate Slim Soft (4)' from products where cae_code = 'CAE-90002'),
              'PRD-14 AC4: an old app ID is not the sheet''s CID: that product is not matched, and its old ID moves aside (OLD-)');
select expect((select count(*) = 3 from products where active), 'PRD-14 AC4: the catalogue is exactly the sheet');
select expect(next_cae_code() = 'CAE-90004', 'PRD-14 AC5: new products continue after the highest CID, in the same format');
insert into products (name) values ('Sheet New After Load');
select expect((select cae_code = 'CAE-90004' from products where name = 'Sheet New After Load'), 'PRD-14 AC5: the next product is CAE-90004');
-- loading again changes nothing
select import_catalogue('GOE', (select jsonb_agg(jsonb_build_object('cid', cae_code, 'parent', parent_name, 'child', name, 'fnsku', 'XSHEET01', 'product_cost', 80,
  'product_cost_currency', 'INR', 'courier_cost', 55, 'courier_currency', 'INR', 'fx_rate', 118, 'selling_price', 4.5, 'referral_pct', 8, 'fba_fee', 1.67, 'promo', 0))
  from products where cae_code = 'CAE-90001'), false);
select expect((select count(*) = 1 from products where cae_code = 'CAE-90001'), 'PRD-14: loading again does not duplicate');
