#!/usr/bin/env bash
# Spins up a throwaway Postgres, applies migrations + seed, runs SQL tests.
# Usage: bash supabase/tests/run.sh [--keep]   (--keep leaves the DB running on port 54329)
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DATA=${TEST_PGDATA:-/tmp/caemora-pgtest}
PORT=${TEST_PGPORT:-54329}
if [ "$(id -u)" = 0 ]; then RUNAS="runuser -u postgres --"; chown_dir() { chown -R postgres "$1"; }; else RUNAS=""; chown_dir() { :; }; fi

if ! $RUNAS "$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1; then
  rm -rf "$DATA"; mkdir -p "$DATA"; chown_dir "$DATA"
  $RUNAS "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
  $RUNAS "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp" -l "$DATA/log" start >/dev/null
fi
PSQL="psql -h /tmp -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists caemora_test" -c "create database caemora_test"
$PSQL -d caemora_test -f supabase/tests/auth_stub.sql
$PSQL -d caemora_test -f supabase/tests/grants.sql
for f in supabase/migrations/*.sql; do $PSQL -d caemora_test -f "$f"; done
$PSQL -d caemora_test -f supabase/seed.sql
# purchase checks that only apply "from now on" (INV-F1) start after the older test files have run
$PSQL -d caemora_test -c "update settings set value = '\"2100-01-01T00:00:00Z\"' where key = 'purchase_checks_from'"
# PUR-22: likewise the reason for a price or courier that isn't the catalogue's (pur21_25.sql turns it on)
$PSQL -d caemora_test -c "update settings set value = '\"2100-01-01T00:00:00Z\"' where key = 'catalogue_reason_from'"
$PSQL -d caemora_test -f supabase/tests/tests.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/pur06.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/ui04.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/companies.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/margins.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/mrg09.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/audit.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/cases.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/receiving.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/sales.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/origin.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/margins10.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/duplicates.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/cae.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/losses.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/inventory.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/dispatch.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/speed.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/roles.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/sales_group.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/batch.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/costs.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/owners.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/issues.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/returns.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/catalogue.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/removals.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/losses2.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/supplier.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/supbox.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/catalogue_sup.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/payfx.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/pay_box.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/rec_match.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/catalogue_sheet.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/costs_boxes.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/dispatch_company.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/tracking.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/margin_save.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/product_edit.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/variants_tracking.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/agenda.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/meeting_notes.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/meeting_apologies.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/price_lock.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/categories_variants.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/payment_change.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/cost_lock_attendance.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/vat.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/fx_checks.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/amazon_inbound.sql >/dev/null
$PSQL -d caemora_test -f supabase/tests/pur21_25.sql >/dev/null
# MRG-09 AC6: upgrade a database that already has margin lines
$PSQL -d postgres -c "drop database if exists caemora_upgrade" -c "create database caemora_upgrade"
$PSQL -d caemora_upgrade -f supabase/tests/auth_stub.sql
$PSQL -d caemora_upgrade -f supabase/tests/grants.sql
for f in supabase/migrations/*.sql; do
  if [[ "$f" > supabase/migrations/20261126000012 ]]; then break; fi
  $PSQL -d caemora_upgrade -f "$f"
done
$PSQL -d caemora_upgrade -f supabase/seed.sql
$PSQL -d caemora_upgrade -c "insert into margin_lines (channel, company_code, name, asin, product_cost, courier_cost, fx_rate, selling_price, referral_pct, fba_fee)
  values ('AMAZON', 'CMR', 'Antifungal Soap - KetoSkin AF 75g', 'B0FMHY3KW5', 90, 70, 115, 8.99, 8, 2.42),
         ('EBAY', 'YD', 'Antifungal soap KetoSkin AF 75g', null, 90, 70, 115, 7.69, null, null),
         ('AMAZON', 'GOE', 'ENO', null, 10, 5, 118, 5, 15, 2.72)" -c "update margin_lines set selling_price = 9.49 where id = 1" \
  -c "insert into products (name) values ('Upgrade test')" \
  -c "insert into purchase_lines (period_month, product_id, company_code, vendor_id, qty, unit_price, courier_per_unit, invoice_date)
      select '2026-11-01', p.id, 'ARC', v.id, 1, 100, 10, '2026-11-20' from products p, vendors v where p.name = 'Upgrade test' and v.name = 'Peace Enterprises'" \
  -c "insert into shipments (period_month, company_code, channel, amazon_shipment_id, created_on) values ('2026-11-01', 'ARC', 'FBA', 'FBA15UPGRADE', '2026-11-20')" \
  -c "insert into shipment_items (shipment_id, purchase_line_id, qty, short_qty) select s.id, pl.id, 1, 1 from shipments s, purchase_lines pl
      where s.amazon_shipment_id = 'FBA15UPGRADE' and pl.product_id = (select id from products where name = 'Upgrade test')"
for f in supabase/migrations/*.sql; do
  if [[ "$f" > supabase/migrations/20261126000012 ]]; then $PSQL -d caemora_upgrade -f "$f"; fi
done
$PSQL -d caemora_upgrade -f supabase/tests/mrg09_upgrade.sql >/dev/null
$PSQL -d caemora_upgrade -f supabase/tests/cases_upgrade.sql >/dev/null
echo "All database tests passed."
if [ "${1:-}" != "--keep" ]; then $RUNAS "$PGBIN/pg_ctl" -D "$DATA" stop >/dev/null; fi
