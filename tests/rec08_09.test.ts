import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paymentBalances } from '../lib/reconciliation.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const page = () => read('app/(app)/reconciliation/page.tsx');

// ---------------------------------------------------------------- REC-08: filter by company
test('REC-08 AC1: a Company filter (All companies or one); one company shows only its balance, payments and credit notes', () => {
  const p = page();
  assert.match(p, /name="company"/);
  assert.match(p, /All companies/);
  assert.match(p, /\.eq\('company_code', company\)/);
  // credit notes for all companies still count for one company's view of the supplier
  assert.match(p, /company_code\.eq\.\$\{company\},company_code\.is\.null/);
});

test('REC-08 AC2 (changed by REC-10 AC3): what was bought that month for the company (or all), by box, with goods, courier, total and pay status', () => {
  const p = page();
  assert.match(p, /v_payable_portions/);
  assert.match(p, /Paid \/ Part paid|'Part paid'/);
});

// ---------------------------------------------------------------- REC-09: balance due before and after each payment
test('REC-09 AC1: each payment shows what was due before it and after it, per company, in date order', () => {
  const rows = [
    { company_code: 'CMR', currency: 'INR', opening_balance: 50000, purchases: 300000, credit_notes: 10000 },
    { company_code: 'ARC', currency: 'INR', opening_balance: 0, purchases: 100000, credit_notes: 0 },
  ];
  const b = paymentBalances(rows, [
    { id: 2, company_code: 'CMR', currency: 'INR', amount: 140000, confirmed: true, paid_on: '2027-01-20' },
    { id: 1, company_code: 'CMR', currency: 'INR', amount: 100000, confirmed: true, paid_on: '2027-01-05' },
    { id: 3, company_code: 'ARC', currency: 'INR', amount: 100000, confirmed: true, paid_on: '2027-01-10' },
  ]);
  assert.deepEqual(b.get(1), { before: 340000, after: 240000, counted: true });
  assert.deepEqual(b.get(2), { before: 240000, after: 100000, counted: true });
  assert.deepEqual(b.get(3), { before: 100000, after: 0, counted: true });
});

test('REC-09 AC2: an unconfirmed payment is not deducted (before = after); after the last payment = the closing due', () => {
  const rows = [{ company_code: 'CMR', currency: 'INR', opening_balance: 0, purchases: 200000, credit_notes: 0 }];
  const b = paymentBalances(rows, [
    { id: 1, company_code: 'CMR', currency: 'INR', amount: 50000, confirmed: false, paid_on: null },
    { id: 2, company_code: 'CMR', currency: 'INR', amount: 150000, confirmed: true, paid_on: '2027-01-05' },
  ]);
  assert.deepEqual(b.get(2), { before: 200000, after: 50000, counted: true });
  assert.deepEqual(b.get(1), { before: 50000, after: 50000, counted: false });
  const p = page();
  assert.match(p, /paymentBalances\(/);
  assert.match(p, /Due before/);
  assert.match(p, /Due after/);
});

test('REC-08/09: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['REC-08', 'REC-09']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
