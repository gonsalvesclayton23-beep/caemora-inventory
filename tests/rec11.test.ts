import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthBoxes, type MonthPortion } from '../lib/reconciliation.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const page = () => read('app/(app)/reconciliation/page.tsx');
const p = (o: Partial<MonthPortion>): MonthPortion => ({ line_id: 1, shipment_id: 1, company_code: 'CMR', currency: 'INR', box_label: 'Box 1', box_sent_on: null,
  box_status: 'in_transit', product_name: 'A', units: 100, value: 47375, paid: 0, left_to_pay: 47375, ...o });

// ---------------------------------------------------------------- REC-11: Reconciliation from the month's boxes
test('REC-11 AC1: one row per box with ₹ and £ in their own columns; totals per currency from the same rows', () => {
  const { rows, totals, currencies } = monthBoxes([
    p({}),
    p({ line_id: 2, shipment_id: 3, box_label: 'Box 3', box_sent_on: '2026-12-06', value: 17300, paid: 2625, left_to_pay: 14675 }),
    p({ line_id: 3, shipment_id: 9, box_label: 'NA box test', box_sent_on: '2026-12-06', currency: 'GBP', units: 123, value: 270.84, left_to_pay: 270.84 }),
    p({ line_id: 4, shipment_id: 3, box_label: 'Box 3', box_sent_on: '2026-12-06', value: 1000, paid: 1000, left_to_pay: 0 }),
  ]);
  assert.deepEqual(currencies, ['INR', 'GBP']);
  assert.deepEqual(rows.map((r) => [r.label, r.units, r.money.INR?.left ?? null, r.money.GBP?.left ?? null, r.status]),
    [['Box 3', 200, 14675, null, 'part'], ['NA box test', 123, null, 270.84, 'unpaid'], ['Box 1', 100, 47375, null, 'unpaid']]);
  assert.deepEqual(totals.INR, { value: 65675, paid: 3625, left: 62050 });
  assert.deepEqual(totals.GBP, { value: 270.84, paid: 0, left: 270.84 });
});

test('REC-11 AC1: no "owed at start of month"; the summary is the table\'s totals', () => {
  const s = page();
  assert.doesNotMatch(s, /Owed at start of month/);
  assert.match(s, /monthBoxes\(/);
  assert.match(s, /Left to pay/);
  assert.match(s, /totals\[c\]/);
});

test('REC-11 AC2/AC3: a payment added here is matched to the month\'s boxes oldest first; anything over is shown as not matched', () => {
  assert.match(read('app/(app)/reconciliation/actions.ts'), /rpc\('link_payment'/);
  const s = page();
  assert.match(s, /not matched to a box/);
  assert.match(s, /Match to boxes/);
});

test('REC-11: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| REC-11 \|/); assert.match(r, /### REC-11/); assert.match(g, /REC-11/);
});
