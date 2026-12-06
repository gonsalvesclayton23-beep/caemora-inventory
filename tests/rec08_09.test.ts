import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

// REC-09 (due before / after each payment) was replaced by REC-11 on 11 Dec 2026: Reconciliation is built from the month's boxes.

test('REC-08/09: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['REC-08', 'REC-09']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
