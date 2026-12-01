// INV-01..INV-06 (29 Nov 2026): home stock at 2 Copperfield Crescent, weekly counts, reorder levels and a shared reorder case.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  againstExpected, countSchedule, filterInventory, REORDER_EXPORT_COLUMNS, reorderText, statusOf, stockText, validateCount,
} from '../lib/inventory.ts';
import { NAV } from '../lib/nav.ts';

const row = (o: Partial<Parameters<typeof statusOf>[0]> & { name?: string }) => ({
  name: 'Product', stock: null as number | null, counted: null as number | null, counted_on: null as string | null, received_since: 0,
  reorder_level: null as number | null, reorder_qty: null as number | null, on_order_ref: null as string | null, ...o,
});

// INV-01 -------------------------------------------------------------------------------------
test('INV-01 AC1: an Inventory tab for everyone; each product has a status of OK, Reorder or Not counted', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/inventory'), { href: '/inventory', label: 'Inventory', who: 'all' });
  assert.equal(statusOf(row({ stock: 100, counted: 100, counted_on: '2026-11-29', reorder_level: 50 })).label, 'OK');
  assert.equal(statusOf(row({ stock: 40, counted: 40, counted_on: '2026-11-29', reorder_level: 50 })).label, 'Reorder');
  assert.equal(statusOf(row({})).label, 'Not counted');
});
test('INV-01 AC2: a delivery since the last count shows both figures', () => {
  assert.equal(stockText(row({ stock: 130, counted: 100, counted_on: '2026-11-29', received_since: 30 })), '130 (counted 100 on 29 Nov 2026, +30 received since)');
  assert.equal(stockText(row({ stock: 100, counted: 100, counted_on: '2026-11-29' })), '100');
});
test('INV-01 AC3: never counted or received shows "Not counted yet"', () => {
  assert.equal(stockText(row({})), 'Not counted yet');
  assert.equal(stockText(row({ stock: 30, received_since: 30 })), '30 (not counted yet, +30 received)');
});
test('INV-01 AC4: the Inventory screen reads the existing product list (no second list)', () => {
  const page = readFileSync('app/(app)/inventory/page.tsx', 'utf8');
  assert.match(page, /from\('v_inventory'\)/);
  assert.doesNotMatch(page, /from\('inventory_products'\)/);
});
test('INV-01 AC5: search "Colgate" or filter by status Reorder', () => {
  const rows = [
    row({ name: 'Colgate Gentle Enamel Expert (pack of 4)', stock: 130, counted: 100, counted_on: '2026-11-29', reorder_level: 50 }),
    row({ name: 'Cockroach traps (pack of 10)', stock: 180, counted: 180, counted_on: '2026-11-29', reorder_level: 200 }),
    row({ name: 'Colgate floss', stock: 10, counted: 10, counted_on: '2026-11-29', reorder_level: 20 }),
  ];
  assert.deepEqual(filterInventory(rows, { q: 'colgate' }).map((r) => r.name), ['Colgate Gentle Enamel Expert (pack of 4)', 'Colgate floss']);
  assert.deepEqual(filterInventory(rows, { status: 'reorder' }).map((r) => r.name), ['Cockroach traps (pack of 10)', 'Colgate floss']);
});

// INV-02 -------------------------------------------------------------------------------------
test('INV-02 AC1: the count sheet: date defaults to today and can change; "Counted by" is the login and cannot', () => {
  const sheet = readFileSync('app/(app)/inventory/count/CountSheet.tsx', 'utf8');
  assert.match(sheet, /type="date"/);
  assert.match(sheet, /Counted by[\s\S]*readOnly/);
});
test('INV-02 AC2: 130 expected, 125 counted → "−5 against expected"', () => {
  assert.equal(againstExpected(125, 130), '−5 against expected');
  assert.equal(againstExpected(132, 130), '+2 against expected');
  assert.equal(againstExpected(130, 130), 'as expected');
  assert.equal(againstExpected(40, null), '');
});
test('INV-02 AC5: a negative number or letters are refused', () => {
  for (const bad of ['-1', 'abc', '1.5']) assert.equal(validateCount(bad), 'Enter a number of units, 0 or more');
  assert.equal(validateCount('0'), null);
  assert.equal(validateCount(''), null);   // left empty = not in this count
});

// INV-03 -------------------------------------------------------------------------------------
test('INV-03 AC1: no level set never shows Reorder', () => {
  assert.equal(statusOf(row({ stock: 0, counted: 0, counted_on: '2026-11-29' })).label, 'OK');
});
test('INV-03 AC2/AC3: at or below the level is Reorder (in red)', () => {
  assert.deepEqual(statusOf(row({ stock: 50, counted: 50, counted_on: '2026-11-29', reorder_level: 50 })), { key: 'reorder', label: 'Reorder', tone: 'red' });
  assert.equal(statusOf(row({ stock: 180, counted: 180, counted_on: '2026-11-29', reorder_level: 200 })).label, 'Reorder');
});
test('INV-03 AC4: a reorder quantity of 300 shows "Order 300"', () => {
  assert.equal(reorderText(300), 'Order 300');
  assert.equal(reorderText(null), 'No reorder quantity set');
});
test('INV-03 AC5: back above the level is OK; on order shows while still low', () => {
  assert.equal(statusOf(row({ stock: 51, counted: 51, counted_on: '2026-11-29', reorder_level: 50 })).label, 'OK');
  assert.equal(statusOf(row({ stock: 40, counted: 40, counted_on: '2026-11-29', reorder_level: 50, on_order_ref: 'PO-77' })).label, 'On order');
});

// INV-04 -------------------------------------------------------------------------------------
test('INV-04 AC1: count day Sunday: on Sunday 29 Nov 2026, "Count due today"', () => {
  assert.deepEqual(countSchedule('2026-11-29', 0, '2026-11-22'), { state: 'due_today', due: '2026-11-29', label: 'Count due today' });
});
test('INV-04 AC2: not counted by Monday 30 Nov 2026 → "Stock count overdue: due Sunday 29 Nov 2026"', () => {
  assert.deepEqual(countSchedule('2026-11-30', 0, '2026-11-22'), { state: 'overdue', due: '2026-11-29', label: 'Stock count overdue: due Sunday 29 Nov 2026' });
  assert.equal(countSchedule('2026-11-30', 0, null).state, 'overdue');
});
test('INV-04 AC3: once counted, the next count is due Sunday 6 Dec 2026 (a count in the 7 days up to the count day covers it)', () => {
  assert.deepEqual(countSchedule('2026-11-30', 0, '2026-11-30'), { state: 'ok', due: '2026-12-06', label: 'Next count due Sunday 6 Dec 2026' });
  assert.equal(countSchedule('2026-11-29', 0, '2026-11-27').state, 'ok');
});
test('INV-04 AC4: the count day is a setting: Saturday moves the due date', () => {
  assert.deepEqual(countSchedule('2026-11-29', 6, '2026-11-21'), { state: 'overdue', due: '2026-11-28', label: 'Stock count overdue: due Saturday 28 Nov 2026' });
});

// INV-05 -------------------------------------------------------------------------------------
test('INV-05 AC1/AC4: the reorder list shows stock, level, quantity, last count, last supplier and price, and exports', () => {
  assert.deepEqual(REORDER_EXPORT_COLUMNS, ['product', 'stock', 'reorder_level', 'order_qty', 'last_counted', 'last_supplier', 'last_price', 'last_price_currency', 'on_order_ref', 'on_order_date', 'action']);   // INV-08 added the action
  assert.match(readFileSync('app/(app)/inventory/reorder/page.tsx', 'utf8'), /Export/);
});
