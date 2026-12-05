// LOS-05..LOS-07 (5 Dec 2026): "Refunds & losses": one register (extends LOS-01..04). Clayton's answers: called "Refunds &
// losses"; everyone (admins and the India team) records losses and reimbursements; viewers read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { lossSummary, LOSS_EXPORT_COLUMNS } from '../lib/losses.ts';
import { OUTCOMES } from '../lib/cases.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('Rename: the tab is "Refunds & losses"', () => {
  assert.equal(NAV.find((n) => n.href === '/losses')?.label, 'Refunds & losses');
  assert.match(read('app/(app)/losses/page.tsx'), /Refunds &amp; losses|Refunds & losses/);
});

test('LOS-05 AC1: each loss opens its source', () => {
  const page = read('app/(app)/losses/page.tsx');
  assert.match(page, /source_link/);
  assert.match(read('app/(app)/losses/[id]/page.tsx'), /source_link/);
});

test('LOS-05 AC2: no landed cost: "Value needed", then "Entered by hand"', () => {
  assert.match(read('app/(app)/losses/page.tsx'), /Value needed/);
  assert.match(read('app/(app)/losses/LossForm.tsx'), /Entered by hand/);
  assert.match(read('app/(app)/losses/actions.ts'), /value_by_hand/);
});

test('LOS-05 AC3: a box shortage can close "Not recovered" (a loss)', () => {
  assert.equal((OUTCOMES as Record<string, string>).not_recovered, 'Not recovered (a loss)');
});

test('LOS-05 AC4 / LOS-06: losses by reason (the admin list); reimbursements with date, amount, reference and who', () => {
  assert.match(read('app/(app)/losses/LossForm.tsx'), /name="reason"|reason:/);
  const p = read('app/(app)/losses/[id]/page.tsx');
  assert.match(p, /<ReimbursementForm/);
  assert.match(p, /recorded_by_name/);
  assert.match(read('app/(app)/losses/actions.ts'), /loss_reimbursements/);
});

const row = (company_code: string, reason: string, gross: number, reimb: number, goods_inr: number | null, reimb_inr = 0) =>
  ({ company_code, reason, gross_gbp: gross, reimbursed_gbp: reimb, net_gbp: gross - reimb, goods_inr, reimbursed_inr: reimb_inr, net_inr: goods_inr == null && !reimb_inr ? null : (goods_inr ?? 0) - reimb_inr, qty: 1 });

test('LOS-07 AC1: summary per company and per reason: gross, reimbursed, net, with ₹ and £ in separate columns', () => {
  const rows = [row('YD', 'other', 28.99, 0, null), row('YD', 'other', 12, 2, 1200), row('GEN', 'damaged_return', 17.5, 0, null), row('ALS', 'other', 18.99, 18.99, null)];
  const s = lossSummary(rows);
  assert.deepEqual(s.byCompany.map((x) => [x.key, x.gross_gbp, x.reimbursed_gbp, x.net_gbp, x.gross_inr, x.net_inr]),
    [['YD', 40.99, 2, 38.99, 1200, 1200], ['GEN', 17.5, 0, 17.5, 0, 0], ['ALS', 18.99, 18.99, 0, 0, 0]]);
  assert.deepEqual(s.byReason.map((x) => [x.key, x.net_gbp]), [['other', 38.99], ['damaged_return', 17.5]]);
  assert.deepEqual([s.total.gross_gbp, s.total.reimbursed_gbp, s.total.net_gbp, s.total.gross_inr], [77.48, 20.99, 56.49, 1200]);
  const page = read('app/(app)/losses/page.tsx');
  assert.match(page, /Gross ₹/);
  assert.match(page, /Gross £/);
});

test('LOS-07 AC2: Export has every field', () => {
  for (const c of ['reason', 'source', 'source_record', 'unit_cost_inr', 'goods_inr', 'gross_gbp', 'reimbursed_gbp', 'reimbursed_inr', 'net_gbp', 'net_inr', 'units_reimbursed', 'units_open', 'value_by_hand', 'cae_code'])
    assert.ok((LOSS_EXPORT_COLUMNS as readonly string[]).includes(c), c);
  assert.match(read('app/(app)/losses/export/route.ts'), /reason/);
});
