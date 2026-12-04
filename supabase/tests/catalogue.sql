-- PRD-10 (4 Dec 2026): every product has a CAE ID; products are chosen from the catalogue everywhere. Runs after returns.sql.
reset role;
-- AC1: every product has a CAE ID, unique
select expect((select count(*) from products where cae_code is null) = 0, 'PRD-10 AC1: every product has a CAE ID');
select expect((select count(*) = count(distinct cae_code) from products), 'PRD-10 AC1: CAE IDs are unique');
set role authenticated;
select test_as(tanvi());
-- AC1: a new product gets the next CAE ID, whatever is passed in; it can't be changed
insert into products (name, cae_code) values ('Catalogue test A', 'CAE9999');
insert into products (name) values ('Catalogue test B');
select expect((select cae_code from products where name = 'Catalogue test A') <> 'CAE9999', 'PRD-10 AC1: the CAE ID is given by the app, not typed');
select expect((select substring(b.cae_code from 4)::int - substring(a.cae_code from 4)::int = 1 from products a, products b where a.name = 'Catalogue test A' and b.name = 'Catalogue test B'),
              'PRD-10 AC1: in sequence');
select expect((select substring(cae_code from 4)::int from products where name = 'Catalogue test A') >
              (select max(substring(cae_code from 4)::int) from margin_products where product_id is distinct from (select id from products where name = 'Catalogue test A')),
              'PRD-10 AC1: after every CAE ID already used (margin lines included)');
select expect_error($$update products set cae_code = 'CAE0001' where name = 'Catalogue test B'$$, '%CAE ID can''t be changed%');
select expect(next_cae_code() = 'CAE' || lpad((substring((select cae_code from products where name = 'Catalogue test B') from 4)::int + 1)::text, 4, '0'), 'PRD-10 AC4: the notice can show the next CAE ID');

-- AC5: a new margin line must be linked to a catalogue product, and carries its CAE ID
select test_as(clayton());
select expect_error($$select save_margin_product('{"name": "Unlinked margin", "product_cost": 1, "courier_cost": 0, "fx_rate": 120, "platforms": []}'::jsonb)$$, '%Choose the catalogue product%');
select save_margin_product(jsonb_build_object('product_id', (select id from products where name = 'Catalogue test A'), 'name', 'Catalogue test A', 'product_cost', 1, 'courier_cost', 0, 'fx_rate', 120, 'platforms', '[]'::jsonb));
select expect((select m.cae_code = p.cae_code from margin_products m join products p on p.id = m.product_id where p.name = 'Catalogue test A'), 'PRD-10 AC5: the margin line shows its product''s CAE ID');
select expect_error($$select save_margin_product(jsonb_build_object('product_id', (select id from products where name = 'Catalogue test A'), 'name', 'Catalogue test A again', 'product_cost', 1, 'courier_cost', 0, 'fx_rate', 120, 'platforms', '[]'::jsonb))$$,
                    '%already has a margin line%');

-- AC6: existing margin lines are linked by FNSKU, ASIN or name; the rest stay "Not linked"; linking later takes the product's ID
reset role;
select test_as(null);   -- old lines were loaded directly (as the spreadsheet import did)
insert into margin_products (name, fnsku, product_cost, courier_cost, fx_rate) values ('Old margin by fnsku', 'X00281S4KZ', 1, 0, 120);   -- Colgate Zig Zag's FNSKU
insert into margin_products (name, product_cost, courier_cost, fx_rate) values ('Catalogue test B', 1, 0, 120), ('Something not in the catalogue', 1, 0, 120);
create temporary table legacy as select id, name, cae_code from margin_products where name in ('Old margin by fnsku', 'Catalogue test B', 'Something not in the catalogue');
select link_margin_products();
select expect((select p.name = 'Colgate Zig Zag Manual Toothbrush' from margin_products m join products p on p.id = m.product_id where m.name = 'Old margin by fnsku'), 'PRD-10 AC6: linked by FNSKU');
select expect((select p.name = 'Catalogue test B' and m.cae_code = p.cae_code from margin_products m join products p on p.id = m.product_id where m.name = 'Catalogue test B'), 'PRD-10 AC6: linked by name, with the product''s ID');
select expect((select product_id is null and cae_code = (select cae_code from legacy where name = 'Something not in the catalogue') from margin_products where name = 'Something not in the catalogue'),
              'PRD-10 AC6: no match: Not linked, keeps its own ID');

-- PRD-10 AC3: a return entered on screen needs a catalogue product; an imported one may wait, flagged
set role authenticated;
select test_as(tanvi());
select expect_error($$insert into returns (kind, platform, company_code, product_text, qty) values ('customer', 'EBAY', 'YD', 'Not a real product', 1)$$, '%returns_product_required%');
insert into returns (kind, platform, company_code, product_text, qty, import_ref) values ('customer', 'EBAY', 'YD', 'Not a real product', 1, 'RTA SHEET-2026 row 99');
select expect((select product_id is null from returns where import_ref = 'RTA SHEET-2026 row 99'), 'PRD-10 AC3: an imported return can wait for its product');
-- an admin links it later; the warning clears; kept in the history
select test_as(clayton());
update returns set product_id = (select id from products where name = 'Catalogue test A') where import_ref = 'RTA SHEET-2026 row 99';
reset role;
select expect((select status from flags where rule = 'product_not_in_catalogue' and entity_id = (select id from returns where import_ref = 'RTA SHEET-2026 row 99')) = 'resolved', 'PRD-10: linked, so the warning cleared');
select expect((select count(*) from audit_log where table_name = 'returns' and action = 'UPDATE' and changed_by = clayton() and new_data ->> 'product_id' is not null
                and row_key = (select id from returns where import_ref = 'RTA SHEET-2026 row 99')::text) = 1, 'PRD-10: the link is in the change history');
