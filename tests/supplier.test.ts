import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dashboardSalesMonths, GROUP_COMPANIES, groupMonth, periodSummary, salesTiles } from '../lib/sales.ts';
import { courierRatchet, increaseNotice, perKgByMonth, ratchetSummary, validateWeight, type MonthRow } from '../lib/supplier.ts';
import { NAV } from '../lib/nav.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- DSH-09: the dashboard and Sales add up the same months
test('DSH-09 AC1: the dashboard\'s 12 months are the Sales tab\'s "Last 12 months" (complete months, ending last month)', () => {
  const m = dashboardSalesMonths('2026-12-05');
  assert.equal(m.length, 12);
  assert.equal(m[0], '2025-12-01');
  assert.equal(m[11], '2026-11-01');
  assert.deepEqual(m, periodSummary([], '12m', '2026-12-05').period.months);
});

test('DSH-09 AC2: the Caemora Group total on the dashboard equals the Sales tab\'s for the same day', () => {
  const rows = [
    { company_code: 'CMR', month: '2025-12-01', amount_gbp: 50000 },   // in both (it was missing from the dashboard)
    { company_code: 'ARC', month: '2026-06-01', amount_gbp: 900000 },
    { company_code: 'YD', month: '2026-12-01', amount_gbp: 12000 },    // this month, still running: in neither
    { company_code: 'GOA', month: '2026-11-01', amount_gbp: 40000 },
  ];
  const months = dashboardSalesMonths('2026-12-05');
  const dashboard = months.map((m) => groupMonth(rows, m)).reduce((t, g) => t + (g.total ?? 0), 0);
  assert.equal(dashboard, 990000);
  assert.equal(periodSummary(rows, '12m', '2026-12-05').group.total, dashboard);
  const tiles = salesTiles(rows, [{ code: 'CMR', name: 'Caemora Ltd' }], '2026-12-05', months);
  assert.equal(tiles[0].total, 50000);
  const page = read('app/(app)/page.tsx');
  assert.match(page, /dashboardSalesMonths\(today\)/);
  assert.match(page, /salesTiles\(.*, months12\)/);
});

// ---------------------------------------------------------------- SUP-01: box weight and courier per kg
test('SUP-01 AC1: every screen that creates a box asks for its weight', () => {
  assert.deepEqual(validateWeight('23'), { kg: 23 });
  assert.deepEqual(validateWeight(' 22.456 '), { kg: 22.46 });
  for (const bad of ['', '0', '-1', 'abc', '101']) assert.ok('error' in validateWeight(bad), bad);
  for (const f of ['app/(app)/shipments/new/NewShipmentForm.tsx', 'app/(app)/purchases/new/PurchaseForm.tsx', 'app/(app)/shipments/pack/PackForm.tsx', 'app/(app)/shipments/[id]/ReceiveForm.tsx'])
    assert.match(read(f), /weight/i, f);
  const actions = read('app/(app)/shipments/actions.ts') + read('app/(app)/purchases/actions.ts');
  assert.equal((actions.match(/validateWeight\(/g) ?? []).length >= 3, true, 'checked in createShipment, putInBox and savePurchase');
});

test('SUP-01 AC3/AC4: the chart: each supplier\'s median courier per kg per month', () => {
  const boxes = [
    { shipment_id: 1, vendor_id: 1, vendor_name: 'Peace Enterprises', currency: 'INR', month: '2027-03-01', courier: 15500, courier_per_kg: 673.91 },
    { shipment_id: 2, vendor_id: 1, vendor_name: 'Peace Enterprises', currency: 'INR', month: '2027-04-01', courier: 6600, courier_per_kg: 330 },
    { shipment_id: 3, vendor_id: 1, vendor_name: 'Peace Enterprises', currency: 'INR', month: '2027-04-01', courier: 8600, courier_per_kg: 373.91 },
    { shipment_id: 4, vendor_id: 2, vendor_name: 'Alibaba', currency: 'GBP', month: '2027-04-01', courier: 0, courier_per_kg: 0 },
  ];
  const s = perKgByMonth(boxes, ['2027-03-01', '2027-04-01', '2027-05-01']);
  assert.equal(s.length, 1, 'boxes with no courier are left out');
  assert.deepEqual(s[0].points.map((p) => [p.per_kg, p.boxes]), [[673.91, 1], [351.96, 2], [null, 0]]);
});

test('SUP-01 AC5 / SUP-02 AC4: Supplier checks is in the menu for admins only', () => {
  // SUP-14: no longer its own menu item: a tab inside Suppliers, admins only
  assert.equal(NAV.find((n) => n.href === '/suppliers')?.who, 'all');
  assert.match(readFileSync('app/(app)/suppliers/SuppliersTabs.tsx', 'utf8'), /admin && <Link href="\/suppliers\/checks"/);
  const page = read('app/(app)/suppliers/checks/page.tsx');
  assert.match(page, /isAdmin\(me\)/);
  assert.match(page, /v_supplier_boxes/);
  assert.match(page, /v_supplier_product_months/);
});

// ---------------------------------------------------------------- SUP-02: courier per product by month
const mk = (month: string, courier: number, units: number, price = 260, product = 'ENO', reasons: string | null = null): MonthRow => ({
  vendor_id: 1, vendor_name: 'Peace Enterprises', product_id: product === 'ENO' ? 1 : 2, product_name: product, currency: 'INR', month, units, price, courier,
  goods: price * units, courier_total: courier * units, reasons,
});

test('SUP-02 AC1: extra paid = Σ (this month\'s courier − the first month\'s) × units, after the first month', () => {
  const [eno] = courierRatchet([mk('2026-01-01', 105, 100), mk('2026-04-01', 130, 50), mk('2026-05-01', 125, 40), mk('2026-06-01', 130, 60)]);
  assert.equal(eno.extra_courier, 25 * 50 + 20 * 40 + 25 * 60);
  assert.deepEqual([eno.first_courier, eno.lowest_courier, eno.latest_courier], [105, 105, 130]);
});

test('SUP-02 AC2: ups and downs; up and stayed up comes first', () => {
  const rows = [
    mk('2026-01-01', 50, 10, 85, 'Soap'), mk('2026-03-01', 60, 10, 85, 'Soap'), mk('2026-04-01', 50, 10, 85, 'Soap'),   // up, then back down
    mk('2026-01-01', 105, 10), mk('2026-02-01', 105, 10), mk('2026-04-01', 130, 10, 260, 'ENO', 'Courier rate up'),   // up and stayed up
  ];
  const [first, second] = courierRatchet(rows);
  assert.equal(first.product_name, 'ENO');
  assert.equal(first.stayed_up, true);
  assert.deepEqual([first.ups, first.downs], [1, 0]);
  assert.deepEqual(first.reasons, ['Courier rate up']);
  assert.equal(second.stayed_up, false);
  assert.deepEqual([second.ups, second.downs], [1, 1]);
  const [sum] = ratchetSummary(rows);
  assert.deepEqual([sum.ups, sum.downs, sum.stayed_up, sum.products], [2, 1, 1, 2]);
  assert.equal(sum.courier_pct, Math.round(((50 + 60 + 50) * 10 + (105 + 105 + 130) * 10) / ((85 * 30) + (260 * 30)) * 1000) / 10);
});

test('SUP-02 AC3: price is shown alongside, with its own extra paid', () => {
  const [eno] = courierRatchet([mk('2026-01-01', 105, 100, 250), mk('2026-02-01', 105, 100, 260)]);
  assert.equal(eno.extra_price, 1000);
  assert.deepEqual([eno.first_price, eno.latest_price, eno.price_ups], [250, 260, 1]);
  assert.match(read('app/(app)/suppliers/checks/page.tsx'), /extra_price/);
});

// ---------------------------------------------------------------- SUP-03: courier invoices
test('SUP-03 AC1: a Courier invoice column on Shipments and an upload on the box', () => {
  assert.match(read('app/(app)/shipments/page.tsx'), /Courier invoice/);
  assert.ok(existsSync('app/(app)/shipments/[id]/CourierInvoiceForm.tsx'));
  assert.match(read('app/(app)/shipments/[id]/CourierInvoiceForm.tsx'), /type="file"/);
});

test('SUP-03 AC2: bill against charged on Supplier checks', () => {
  assert.match(read('app/(app)/suppliers/checks/page.tsx'), /v_courier_invoice_check/);
});

// ---------------------------------------------------------------- SUP-04: a reason for an increase
test('SUP-04 AC1: a courier or price above this supplier\'s last line needs a reason', () => {
  const last = { courier_per_unit: 105, unit_price: 260, currency: 'INR' };
  assert.equal(increaseNotice({ courier: 110, price: 260 }, last, 'INR'), 'Courier is up from ₹105 to ₹110');
  assert.equal(increaseNotice({ courier: 105, price: 270 }, last, 'INR'), 'Price is up from ₹260 to ₹270');
  assert.equal(increaseNotice({ courier: 100, price: 250 }, last, 'INR'), null);
  assert.equal(increaseNotice({ courier: 200, price: 999 }, last, 'GBP'), null, 'a different currency is not compared');
  assert.equal(increaseNotice({ courier: 110, price: 260 }, null, 'INR'), null, 'first purchase');
  const form = read('app/(app)/purchases/new/PurchaseForm.tsx');
  assert.match(form, /increaseNotice\(/);
  assert.match(form, /increaseReason/);
  assert.match(read('app/(app)/purchases/actions.ts'), /increase_reason/);
});

test('SUP-04 AC2: the box shows its own courier per kg to whoever enters it', () => {
  const page = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(page, /v_box_courier/);
  assert.match(page, /per kg/);
});

test('Guide and requirements describe the supplier checks', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['SUP-01', 'SUP-02', 'SUP-03', 'SUP-04', 'DSH-09']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(g, new RegExp(id)); }
});
