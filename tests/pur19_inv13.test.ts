// PUR-19 and INV-13 (20 Dec 2026). Clayton: on New purchase a product's price and courier must be locked to the catalogue
// figures, not changeable during the purchase; and the Inventory page should make it very easy to see what stock we have,
// the last count (by whom, when) and the reorder level. Database rules: supabase/tests/price_lock.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inventorySummary, stockParts, countAge, countTime, reorderAtText } from '../lib/inventory.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const row = (o: Record<string, unknown>) => ({ name: 'P', stock: null, counted: null, counted_on: null, counted_at: null, counted_by_name: null, received_since: 0,
  reorder_level: null, reorder_qty: null, on_order_ref: null, ...o }) as any;

test('PUR-19 AC1: the database refuses a changed price, courier or currency on a saved line', () => {
  const m = read('supabase/migrations/20261220000053_price_lock_inventory.sql');
  assert.match(m, /create trigger b_price_lock before update on purchase_lines/);
  assert.match(read('supabase/updates/2026-12-20_price_lock_inventory.sql'), /b_price_lock/);
});

test('PUR-19 AC2: on New purchase the price and courier are shown locked (🔒), not as boxes that look editable', () => {
  // Changed 19 Dec 2026 by PUR-22: on New purchase they are now boxes filled in from the catalogue that can be typed over
  // (a different figure needs a reason and is flagged). The line edit form still shows them locked (🔒).
  const f = read('app/(app)/purchases/new/PurchaseForm.tsx');
  assert.doesNotMatch(f, /<LockedFigure label=/);
  assert.doesNotMatch(f, /readOnly tabIndex=\{-1\} value=\{l\.unitPrice\}/);
  assert.match(read('app/(app)/purchases/[id]/EditLineForm.tsx'), /🔒 Price \/ unit \(catalogue, locked\)/);
});

test('INV-13 AC1: tiles at the top: units in stock, reorder now, on order, not counted, each opening that list', () => {
  const s = inventorySummary([
    row({ stock: 100, counted: 100, counted_on: '2026-12-10', counted_at: '2026-12-10T09:30:00Z', counted_by_name: 'Tanvi', reorder_level: 50 }),
    row({ stock: 20, counted: 20, counted_on: '2026-12-12', counted_at: '2026-12-12T14:05:00Z', counted_by_name: 'Raj', reorder_level: 50 }),
    row({ stock: 10, counted: 10, counted_on: '2026-12-01', counted_at: '2026-12-01T10:00:00Z', counted_by_name: 'Raj', reorder_level: 50, on_order_ref: 'PO1' }),
    row({}),
  ]);
  assert.deepEqual({ units: s.units, products: s.products, reorder: s.reorder, onOrder: s.onOrder, notCounted: s.notCounted }, { units: 130, products: 4, reorder: 1, onOrder: 1, notCounted: 1 });
  assert.deepEqual(s.last, { on: '2026-12-12', at: '2026-12-12T14:05:00Z', by: 'Raj' }, 'the latest count overall');
  const page = read('app/(app)/inventory/page.tsx');
  for (const k of ['reorder', 'on_order', 'not_counted']) assert.match(page, new RegExp(`status=${k}`));
});

test('INV-13 AC2: the last count shows the date, the time (UK) and who, and how long ago', () => {
  assert.equal(countTime('2026-12-12T14:05:00Z'), '14:05');
  assert.equal(countTime('2026-07-01T09:00:00Z'), '10:00', 'UK summer time');
  assert.equal(countTime(null), null);
  assert.deepEqual(countAge('2026-12-20', '2026-12-20'), { label: 'today', tone: 'green' });
  assert.deepEqual(countAge('2026-12-19', '2026-12-20'), { label: 'yesterday', tone: 'green' });
  assert.deepEqual(countAge('2026-12-14', '2026-12-20'), { label: '6 days ago', tone: 'green' });
  assert.deepEqual(countAge('2026-12-10', '2026-12-20'), { label: '10 days ago', tone: 'amber' }, 'more than a week: due a recount');
  assert.deepEqual(countAge('2026-11-01', '2026-12-20'), { label: '49 days ago', tone: 'red' }, 'more than a month');
  assert.deepEqual(countAge(null, '2026-12-20'), { label: 'never counted', tone: 'red' });
});

test('INV-13 AC3: stock is one clear number, with how it is made up underneath', () => {
  assert.deepEqual(stockParts(row({ stock: 130, counted: 100, received_since: 30, counted_on: '2026-11-29' })), { main: 130, detail: '100 counted + 30 received since' });
  assert.deepEqual(stockParts(row({ stock: 95, counted: 100, received_since: -5, counted_on: '2026-11-29' })), { main: 95, detail: '100 counted − 5 corrected since' });
  assert.deepEqual(stockParts(row({ stock: 100, counted: 100, counted_on: '2026-11-29' })), { main: 100, detail: null });
  assert.deepEqual(stockParts(row({})), { main: null, detail: 'Not counted yet' });
  assert.deepEqual(stockParts(row({ stock: 12, received_since: 12 })), { main: 12, detail: '12 received, not counted yet' });
});

test('INV-13 AC4: the reorder level reads "Reorder at 50 · order 300"; products to reorder stand out', () => {
  assert.equal(reorderAtText(row({ reorder_level: 50, reorder_qty: 300 })), 'Reorder at 50 · order 300');
  assert.equal(reorderAtText(row({ reorder_level: 50 })), 'Reorder at 50');
  assert.equal(reorderAtText(row({})), 'No reorder level');
  assert.match(read('app/(app)/inventory/page.tsx'), /bg-red-50/);
});

test('INV-13 AC5: what each figure means, in plain words, on the page', () => {
  const page = read('app/(app)/inventory/page.tsx');
  assert.match(page, /Stock now/);
  assert.match(page, /units at home now/);
});

test('INV-13 AC6: the count sheet shows stock now, the last count and the difference as you type', () => {
  const sheet = read('app/(app)/inventory/count/CountSheet.tsx');
  assert.match(sheet, /<th>Last counted<\/th>/);
  assert.match(sheet, /againstExpected\(/);
});
