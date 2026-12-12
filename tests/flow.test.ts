import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextBoxNo } from '../lib/boxflow.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const form = () => read('app/(app)/purchases/new/PurchaseForm.tsx');

// ---------------------------------------------------------------- PUR-09: a purchase is a box
test('PUR-09 AC1 (changed by SHP-10): New purchase starts as a new box, numbered one after the month\'s highest box number (any company)', () => {
  assert.equal(nextBoxNo(['1', '3', 'NA box test', null, ' 2 ']), '4');
  assert.equal(nextBoxNo([]), '1');
  assert.equal(nextBoxNo(['BX1', 'Box A']), '1');
  const f = form();
  assert.match(f, /New box/);
  assert.match(f, /nextBoxNos/);
  assert.match(read('app/(app)/purchases/new/page.tsx'), /boxNosByMonth\(/);
  assert.match(f, /props\.nextBoxNos\[month\]/);
});

test('PUR-09 AC2: date sent starts as today; Amazon ID, tracking and courier are entered on the box', () => {
  // changed by PUR-13/14/15 (16 Dec 2026): date sent is optional, the Amazon shipment ID comes with the FBA destination
  // (required there), and tracking no. and courier are shown (optional) instead of being under "More details"
  const f = form();
  assert.match(f, /Date sent \(optional\)/);
  assert.match(f, /createdOn: props\.today/);
  assert.match(f, /Tracking no\. \(optional\)/);
});

test('PUR-09 AC3: the box shows Total, Paid, Left to pay and "Pay this box" for admins', () => {
  // changed by PUR-18 (16 Dec 2026): saving stays on Purchases (new purchase on top) instead of opening the box
  assert.match(read('app/(app)/purchases/actions.ts'), /redirect\(`\/purchases\?month=/);
  const box = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(box, /Pay this box/);
  assert.match(box, /box=\$\{s\.id\}/);
  assert.match(box, /Left to pay/);
});

// ---------------------------------------------------------------- PAY-07: one simple way to pay
test('PAY-07 AC1: Pay supplier lists every unpaid box for the supplier and company (no payment type, no month); a box can be pre-ticked', () => {
  const p = read('app/(app)/reconciliation/pay/page.tsx');
  assert.doesNotMatch(p, /name="kind"/);
  assert.doesNotMatch(p, /name="month"/);
  assert.match(p, /\.gt\('left_to_pay', 0\)/);
  assert.match(p, /sp\.box/);
  assert.match(read('app/(app)/reconciliation/pay/PayForm.tsx'), /initialTicked/);
});

test('PAY-07 AC2: the payment is filed in the month it was paid', () => {
  assert.match(read('app/(app)/reconciliation/pay/actions.ts'), /period_month: `\$\{p\.paidOn\.slice\(0, 7\)\}-01`/);
});

// ---------------------------------------------------------------- REC-12: Reconciliation only shows
test('REC-12 AC1: payments are made only on Pay supplier; Reconciliation has a "Pay boxes" button, no payment form', () => {
  const r = read('app/(app)/reconciliation/page.tsx');
  assert.doesNotMatch(r, /<PaymentForm/);
  assert.match(r, /Pay boxes/);
  assert.doesNotMatch(read('app/(app)/reconciliation/forms.tsx'), /export function PaymentForm/);
  assert.doesNotMatch(read('app/(app)/reconciliation/actions.ts'), /export async function addPayment/);
});

test('PUR-09, PAY-07, REC-12: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PUR-09', 'PAY-07', 'REC-12']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
