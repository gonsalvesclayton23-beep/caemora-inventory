// 1 Dec 2026: INV-08 (a product owner; an Action column "Contact for reorder: Priya"), OPX-04 (operating costs in £ and ₹
// with a monthly chart on Enter costs), AUD-05 (names, not emails, in the audit log). Clayton's answers: the owner can be anyone
// in the company; everyone sees who to contact; no unit count in the action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reorderAction, REORDER_EXPORT_COLUMNS } from '../lib/inventory.ts';
import { costSummary, costSeries, yearlyCosts } from '../lib/costs.ts';
import { salesPeriod } from '../lib/sales.ts';
import { describeEntry } from '../lib/audit.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const row = (extra: Record<string, unknown>) => ({ name: 'Traps', stock: 3, counted: 3, counted_on: '2026-11-29', received_since: 0, reorder_level: 5, reorder_qty: 20,
  on_order_ref: null, on_order_date: null, on_order_by_name: null, owner_name: 'Priya', ...extra });

// INV-08 -----------------------------------------------------------------------------------------
test('INV-08 AC2: the Action says who to contact (no unit count)', () => {
  assert.deepEqual(reorderAction(row({})), { text: 'Contact for reorder: Priya', tone: 'red' });
  assert.deepEqual(reorderAction(row({ owner_name: null })), { text: 'No product owner set', tone: 'amber' });
  assert.deepEqual(reorderAction(row({ on_order_ref: 'PE-1', on_order_date: '2026-11-28', on_order_by_name: 'Raj' })), { text: 'Ordered by Raj, 28 Nov 2026 (ref PE-1)', tone: 'grey' });
  assert.deepEqual(reorderAction(row({ stock: 50 })), { text: '', tone: 'grey' }, 'OK: nothing to do');
  assert.deepEqual(reorderAction(row({ counted: null, stock: null })), { text: '', tone: 'grey' });
});

test('INV-08 AC2/AC3: an Action column on Inventory and the Reorder list, and in its CSV', () => {
  for (const f of ['app/(app)/inventory/page.tsx', 'app/(app)/inventory/reorder/page.tsx']) {
    assert.match(read(f), /<th>Action<\/th>/, f);
    assert.match(read(f), /reorderAction\(/, f);
  }
  assert.equal(REORDER_EXPORT_COLUMNS.at(-1), 'action');
  assert.match(read('app/(app)/inventory/reorder/export/route.ts'), /reorderAction\(/);
});

test('INV-08 AC1: an admin chooses the product owner on the product\'s inventory page', () => {
  assert.match(read('app/(app)/inventory/[id]/page.tsx'), /<OwnerForm/);
  assert.match(read('app/(app)/inventory/actions.ts'), /set_product_owner/);
});

// OPX-04 -----------------------------------------------------------------------------------------
const c = (month: string, category: string, gbp: number, inr: number) =>
  ({ month, category, category_label: category, colleague_id: null, colleague_name: null, company_code: 'CMR', amount_gbp: gbp, amount_inr: inr });
const rows = [c('2026-11-01', 'salaries', 207.56, 25000), c('2026-11-01', 'salaries', 207.56, 25000), c('2026-10-01', 'rent', 900, 108000)];

test('OPX-04 AC1: totals in £ and ₹ (Clayton\'s November: 2 × ₹25,000 = ₹50,000 = £415.12)', () => {
  const s = costSummary(rows, [], 'last_month', '2026-12-01');
  assert.equal(s.total, 415.12);
  assert.equal(s.totalInr, 50000);
  const inr = costSummary(rows, [], 'last_month', '2026-12-01', 'INR');
  assert.equal(inr.total, 50000, 'shown in ₹');
  assert.equal(inr.byCategory[0].total, 50000);
  const page = read('app/(app)/costs/enter/page.tsx');
  assert.match(page, /totalInr/);
  assert.match(page, /₹/);
});

test('OPX-04 AC2: a monthly chart on Enter costs with a £ / ₹ switch; nothing entered is a gap', () => {
  const p = salesPeriod('3m', '2026-12-01');
  const inr = costSeries(rows, p, 'INR');
  assert.deepEqual(inr.map((x) => x.total), [null, 108000, 50000]);
  assert.deepEqual(costSeries(rows, p).map((x) => x.total), [null, 900, 415.12]);
  const page = read('app/(app)/costs/enter/page.tsx');
  assert.match(page, /<CostTrend/);
  assert.match(read('components/CostTrend.tsx'), /'GBP' \| 'INR'|setCurrency/);
});

test('OPX-04 AC3: the overview offers ₹ too; % of sales stays in £', () => {
  const y = yearlyCosts(rows, [{ company_code: 'CMR', month: '2026-11-01', amount_gbp: 4151.2 }]);
  assert.equal(y[0].totalInr, 158000);
  assert.equal(y[0].pctOfSales, 31.7, '£1,315.12 of £4,151.20, worked out in £');
  assert.match(read('components/CostPanel.tsx'), /setCurrency/);
});

test('OPX-02 fix: after "Cost added" the whole form resets together (currency and its label agree)', () => {
  const f = read('app/(app)/costs/forms.tsx');
  assert.match(f, /key=\{round\}/, 'the form is made fresh after each save');
});

// AUD-05 -----------------------------------------------------------------------------------------
test('AUD-05: sign-ins show the person\'s name, not their email', () => {
  const people = new Map([['priya@example.test', 'Priya']]);
  const base = { id: 1, changed_at: '2026-12-01T10:00:00Z', table_name: 'auth', row_key: null, old_data: null, reason: null, period_month: null, changed_by_email: 'priya@example.test' };
  assert.equal(describeEntry({ ...base, action: 'SIGN_IN', new_data: { email: 'priya@example.test' }, changed_by: 'u1', changed_by_name: 'Priya' } as any, { people }).record, 'Priya');
  assert.equal(describeEntry({ ...base, action: 'SIGN_IN_FAILED', new_data: { email: 'Priya@Example.test' }, changed_by: null, changed_by_name: null } as any, { people }).record, 'Priya (wrong password)');
  assert.equal(describeEntry({ ...base, action: 'SIGN_IN_FAILED', new_data: { email: 'guess@x.test' }, changed_by: null, changed_by_name: null } as any, { people }).record, 'guess@x.test (no such login)');
  const page = read('app/(app)/audit/page.tsx');
  assert.doesNotMatch(page, /r\.changed_by_email \|\|/, 'the Who column never falls back to an email');
});
