-- FX-03 / PAY-13: rupee payments checked against the ECB rate; the month's Wise rate follows its payments.
-- Runs after vat.sql. clayton = admin.
reset role; select test_as(null);
insert into periods (month) values ('2028-03-01') on conflict do nothing;
insert into daily_fx_rates (rate_date, inr_per_gbp, eur_inr, eur_gbp) values ('2028-03-10', 120, 100, 0.8333) on conflict (rate_date) do update set inr_per_gbp = 120;
set role authenticated;
select test_as(clayton());

-- PAY-13 AC1: ₹182.47 per £1 against an ECB rate of ₹120 is refused, saying both rates
select expect_error($$insert into payments (period_month, company_code, vendor_id, currency, amount, amount_gbp, paid_on)
  select '2028-03-01', 'CMR', id, 'INR', 182470, 1000, '2028-03-11' from vendors where name = 'Peace Enterprises'$$, '%₹182.47 per £1, more than 10% away from the ECB rate of ₹120.00 on 11 Mar 2028%');
-- within 10% is fine (Wise is about 1% under)
insert into payments (period_month, company_code, vendor_id, currency, amount, amount_gbp, paid_on, reference)
select '2028-03-01', 'CMR', id, 'INR', 118800, 1000, '2028-03-11', 'FX03-A' from vendors where name = 'Peace Enterprises';
-- FX-03 AC3: the month's Wise rate follows its payments at once
select expect((select inr_per_gbp = 118.8 and source = 'payments' from fx_rates where month = '2028-03-01'), 'FX-03 AC3: the rate is worked out as soon as a payment is saved');
insert into payments (period_month, company_code, vendor_id, currency, amount, amount_gbp, paid_on, reference)
select '2028-03-01', 'ARC', id, 'INR', 121200, 1000, '2028-03-12', 'FX03-B' from vendors where name = 'Peace Enterprises';
select expect((select inr_per_gbp = 120 from fx_rates where month = '2028-03-01'), 'FX-03 AC3: ₹240,000 ÷ £2,000 = ₹120');
-- PAY-13 AC1: changing the £ later is checked too
select expect_error($$update payments set amount_gbp = 500 where reference = 'FX03-B'$$, '%more than 10% away%');
-- a payment's other details can still be changed
update payments set notes = 'checked' where reference = 'FX03-B';
-- a monthly rate is never deleted when payments are (the months imported from the sheet keep theirs)
delete from payments where reference in ('FX03-A', 'FX03-B');
select expect((select count(*) = 1 from fx_rates where month = '2028-03-01'), 'FX-03 AC3: the rate stays when payments are removed');

-- no ECB rate near the date: nothing to compare with, so it is saved
insert into payments (period_month, company_code, vendor_id, currency, amount, amount_gbp, paid_on, reference)
select '2028-03-01', 'CMR', id, 'INR', 150000, 1000, '2028-06-30', 'FX03-C' from vendors where name = 'Peace Enterprises';
delete from payments where reference = 'FX03-C';
