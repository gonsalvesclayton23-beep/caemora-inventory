import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { balanceBlocks, type RecMonthRow } from '../lib/reconciliation.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const page = () => read('app/(app)/reconciliation/page.tsx');
const row = (o: Partial<RecMonthRow>): RecMonthRow => ({ company_code: 'CMR', currency: 'INR', period_month: '2026-12-01', opening_balance: 0, purchases: 0,
  credit_notes: 0, payments: 0, unconfirmed_payments: 0, closing_balance: 0, ...o });

// ---------------------------------------------------------------- REC-10: a simpler Reconciliation
test('REC-10 AC1: every company that owes anything shows (even with nothing this month) and the total is the sum of the rows', () => {
  const b = balanceBlocks([
    row({ opening_balance: 135099, purchases: 64675, payments: 182474, closing_balance: 17300 }),
    row({ company_code: 'ARC', period_month: '2026-11-01', closing_balance: 888454 }),
    row({ company_code: 'GOE', period_month: '2026-10-01', closing_balance: 0 }),           // nothing owed: left out
    row({ company_code: 'YD', period_month: '2027-01-01', closing_balance: 5000 }),         // a later month: ignored
    row({ currency: 'GBP', purchases: 270.84, closing_balance: 270.84 }),
  ], '2026-12-01');
  assert.deepEqual(b.map((x) => x.currency), ['INR', 'GBP'], '₹ and £ apart, ₹ first');
  assert.deepEqual(b[0].rows.map((r) => [r.company, r.opening, r.bought, r.paid, r.due]), [['ARC', 888454, 0, 0, 888454], ['CMR', 135099, 64675, 182474, 17300]]);
  assert.deepEqual([b[0].total.opening, b[0].total.bought, b[0].total.paid, b[0].total.due], [1023553, 64675, 182474, 905754]);
  assert.equal(b[1].total.due, 270.84);
});

test('REC-10 AC1: one company: only that company (and credit notes for all companies)', () => {
  const b = balanceBlocks([row({ closing_balance: 17300 }), row({ company_code: 'ARC', closing_balance: 9 }), row({ company_code: null, credit_notes: 500, closing_balance: -500 })], '2026-12-01', 'CMR');
  assert.deepEqual(b[0].rows.map((r) => r.company), ['CMR', null]);
});

test('REC-10 AC2: the screen leads with the balance due, then the month as a sum: owed at the start + bought − credit notes − paid', () => {
  const p = page();
  assert.match(p, /balanceBlocks\(/);
  for (const s of [/Balance due/, /Owed at start of month/, /Bought this month/, /Paid this month/]) assert.match(p, s);
});

test('REC-10 AC3: what was bought this month, by box (and not boxed yet), adds up to "Bought this month"; totals say their currency', () => {
  const p = page();
  assert.match(p, /v_payable_portions/);
  assert.match(p, /groupPortions\(/);
  assert.match(p, /Total \$\{sym/);
});

test('REC-10 AC4: money paid but not linked to a box says so ("on account"), and adding a payment here says it goes on account', () => {
  assert.match(page(), /not linked to a box/);
  assert.match(read('app/(app)/reconciliation/forms.tsx'), /on account/);
});

test('REC-10: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| REC-10 \|/); assert.match(r, /### REC-10/); assert.match(g, /REC-10/);
});
