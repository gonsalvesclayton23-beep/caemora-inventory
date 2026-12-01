-- INV-08 (product owner and "Contact for reorder") and OPX-04 (costs in £ and ₹). Runs after costs.sql (Priya and Sam exist).
set role authenticated;

-- INV-08 AC1: an admin sets a product's owner, from the colleagues list
select test_as(clayton());
select set_reorder((select id from products where name = 'Grp Brush C'), 5, 20);
select set_product_owner((select id from products where name = 'Grp Brush C'), (select id from colleagues where name = 'Priya'));
select expect((select owner_name = 'Priya' and owner_id = (select id from colleagues where name = 'Priya') from v_inventory where name = 'Grp Brush C'), 'INV-08 AC1: owner set');
select test_as(tanvi());
select expect_error($$select set_product_owner((select id from products where name = 'Grp Brush C'), null)$$, '%Only an admin%');
-- INV-08 AC2: everyone sees who to contact (the name only; never the colleagues list or pay)
select expect((select owner_name from v_inventory where name = 'Grp Brush C') = 'Priya', 'INV-08 AC2: the India team sees the contact''s name');
select expect((select count(*) from colleagues) = 0 and (select count(*) from operating_costs) = 0, 'INV-08: …but not the colleagues list or any pay');
select test_as(dee());
select expect((select owner_name from v_inventory where name = 'Grp Brush C') = 'Priya', 'INV-08 AC2: everyone signed in sees it');

-- INV-08 AC2: stock 3 ≤ level 5 → Reorder; the shared case names the contact
select test_as(clayton());
select expect((select status = 'reorder' from v_inventory where name = 'Grp Brush C'), 'INV-08: Grp Brush C (3) is Reorder');
select expect((select title like '%Contact for reorder: Priya%' from cases where rule = 'reorder_needed' and entity_id = (select id from products where name = 'Grp Brush C') and status <> 'resolved'),
  'INV-08 AC2: the reorder case names who to contact');
-- changing the owner updates the case; no owner says so
select set_product_owner((select id from products where name = 'Grp Brush C'), null);
select expect((select owner_name is null from v_inventory where name = 'Grp Brush C'), 'INV-08: owner cleared');
select expect((select title not like '%Contact%' from cases where rule = 'reorder_needed' and entity_id = (select id from products where name = 'Grp Brush C') and status <> 'resolved'),
  'INV-08: no owner, no contact in the case');
select set_product_owner((select id from products where name = 'Grp Brush C'), (select id from colleagues where name = 'Priya'));
reset role;
select expect((select count(*) from audit_log where table_name = 'inventory_items' and action = 'UPDATE' and changed_by = clayton()
                and new_data ->> 'owner_colleague_id' is not null) >= 1, 'INV-08 AC1: owner changes in the Audit log with who');

-- OPX-04 AC1: every cost in ₹ too: ₹ as entered; £ × the day's rate of the date paid (month's rate before daily rates)
set role authenticated;
select test_as(clayton());
select expect((select amount_inr = 60000 from v_operating_costs where category = 'salaries' and currency = 'INR' and paid_on = '2026-12-06'), 'OPX-04 AC1: ₹ as entered');
select expect((select amount_inr = 2100 * 120 and inr_per_gbp_used = 120 from v_operating_costs where category = 'salaries' and currency = 'GBP' and paid_on = '2026-12-28'),
  'OPX-04 AC1: £2,100 on 28 Dec at that day''s rate (120) = ₹252,000');
insert into operating_costs (paid_on, category, company_code, currency, amount) values ('2026-10-09', 'postage', 'ARC', 'GBP', 10);
select expect((select amount_inr = round(10 * (select inr_per_gbp from v_fx where month = '2026-10-01'), 2) from v_operating_costs where paid_on = '2026-10-09'),
  'OPX-04 AC1: before daily rates began, the month''s rate');
reset role;
