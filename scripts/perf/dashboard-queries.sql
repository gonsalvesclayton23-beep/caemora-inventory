-- NFR-07 AC6: the queries the Dashboard and Purchases screens make, run as a signed-in admin (row-level security on).
-- Usage: bash scripts/perf/time-queries.sh <database>   (each must finish in under 100 ms)
select refresh_daily_checks_if_due();
select rule, severity from flags where status = 'open' limit 10000;
select count(*) from shipments where status = 'in_transit';
select * from dashboard_monthly(12, date_trunc('month', current_date)::date);
select rate_date, inr_per_gbp, fetched_at from daily_fx_rates order by rate_date desc limit 40;
select company_code, line_total_inr, line_total_gbp, qty from v_purchase_lines where period_month = date_trunc('month', current_date)::date limit 5000;
select company_code, closing_balance, period_month from v_reconciliation where vendor_name = 'Peace Enterprises' and currency = 'INR' and company_code is not null order by period_month desc limit 2000;
select * from dashboard_by_origin(12, date_trunc('month', current_date)::date);
select day, orders, note from daily_dispatch where day >= current_date - 31;
select company_code, month, amount_gbp from company_sales where month >= current_date - 366;
select count(*) from v_my_cases;
select * from v_purchase_lines where period_month = '2026-10-01' order by period_month desc, id desc limit 1000;
select * from v_purchase_lines order by period_month desc, id desc limit 1000;
select purchase_line_id, summary, box_count, boxed_qty from v_line_boxes;
select id, company_code, vendor_id, invoice_no, file_name from invoice_files;
