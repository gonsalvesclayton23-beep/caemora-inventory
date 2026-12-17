// PUR-20 (24 Dec 2026): the month's spend at the top of Purchases; REC-13..15: the month at a glance on Reconciliation,
// a chart of purchases, and how much each company paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthSpend, paidFrom, spendSeries, lastMonths } from '../lib/spend';

const purchases = readFileSync('app/(app)/purchases/page.tsx', 'utf8');
const recon = readFileSync('app/(app)/reconciliation/page.tsx', 'utf8');

const portions = [
  { currency: 'INR', value: 70371, paid: 70371, left_to_pay: 0 },
  { currency: 'INR', value: 61215, paid: 61215, left_to_pay: 0 },
  { currency: 'INR', value: 67922, paid: 67437, left_to_pay: 485 },
  { currency: 'GBP', value: 120.5, paid: 0, left_to_pay: 120.5 },
];

test('PUR-20 AC1: the month\'s purchases in ₹ and in £, what is paid and what is left to pay', () => {
  const s = monthSpend(portions);
  assert.deepEqual(s.INR, { bought: 199508, paid: 199023, left: 485 });
  assert.deepEqual(s.GBP, { bought: 120.5, paid: 0, left: 120.5 });
  assert.equal(s.allPaid, false);
  // nothing bought: both currencies are still there, at 0, and nothing is outstanding
  const none = monthSpend([]);
  assert.deepEqual(none.INR, { bought: 0, paid: 0, left: 0 }); assert.equal(none.allPaid, true);
  assert.equal(monthSpend([{ currency: 'INR', value: 500000, paid: 500000, left_to_pay: 0 }]).allPaid, true);
});

test('PUR-20 AC2: it sits at the top of Purchases and follows the month (and company) chosen', () => {
  assert.match(purchases, /<SpendStrip /);
  assert.match(purchases, /from\('v_payable_portions'\)\.select\('currency, value, paid, left_to_pay'\)\.eq\('period_month', month\)/);
  assert.ok(purchases.indexOf('<SpendStrip ') < purchases.indexOf('<Filters '));
});

test('REC-13 AC1: Reconciliation opens on the month at a glance for all suppliers: bought, paid, left, ₹ and £', () => {
  assert.match(recon, /REC-13/);
  assert.match(recon, /<SpendStrip /);
});

test('REC-14 AC1: purchases per month in ₹ and £ for the last month, 3, 6 or 12 months', () => {
  assert.deepEqual(lastMonths('2026-12-01', 3), ['2026-10-01', '2026-11-01', '2026-12-01']);
  assert.deepEqual(lastMonths('2026-02-01', 3), ['2025-12-01', '2026-01-01', '2026-02-01']);
  const rows = [
    { period_month: '2026-11-01', currency: 'INR', value: 100, paid: 100 }, { period_month: '2026-12-01', currency: 'INR', value: 250, paid: 50 },
    { period_month: '2026-12-01', currency: 'GBP', value: 40, paid: 40 }, { period_month: '2026-12-01', currency: 'INR', value: 50, paid: 0 },
  ];
  assert.deepEqual(spendSeries(rows, ['2026-10-01', '2026-11-01', '2026-12-01']), [
    { month: '2026-10-01', inr: 0, gbp: 0, paidInr: 0, paidGbp: 0 },
    { month: '2026-11-01', inr: 100, gbp: 0, paidInr: 100, paidGbp: 0 },
    { month: '2026-12-01', inr: 300, gbp: 40, paidInr: 50, paidGbp: 40 },
  ]);
  for (const n of ['1', '3', '6', '12']) assert.ok(recon.includes(`'${n}'`), n);
  assert.match(recon, /<SpendChart /);
});

test('REC-15 AC1: how much each company paid this month, ₹ and the £ that left its account', () => {
  const names = new Map([['CMR', 'Caemora Ltd'], ['GOE', 'Goenche Ltd']]);
  const r = paidFrom([
    { paid_from_company: 'GOE', paid_from: null, currency: 'INR', amount: 199023, amount_gbp: 1756.12 },
    { paid_from_company: 'CMR', paid_from: null, currency: 'INR', amount: 50000, amount_gbp: null },
    { paid_from_company: 'CMR', paid_from: null, currency: 'GBP', amount: 300, amount_gbp: null },
    { paid_from_company: null, paid_from: 'Clayton (personal)', currency: 'INR', amount: 1000, amount_gbp: 9 },
  ], names);
  assert.deepEqual(r.map((x) => [x.label, x.inr, x.gbp, x.gbpMissing]), [
    ['Goenche Ltd', 199023, 1756.12, 0], ['Caemora Ltd', 50000, 300, 1], ['Clayton (personal)', 1000, 9, 0]]);
  assert.match(recon, /Paid from each company/);
});
