import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SUPPLIER_KINDS, validateSupplier } from '../lib/suppliers.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });

// ---------------------------------------------------------------- SUP-12: suppliers in the app
test('SUP-12 AC1: a supplier needs a name, a type, a 2-letter country and ₹ or £; other names are comma-separated', () => {
  const ok = validateSupplier({ name: '  Krishna   Pharma ', kind: 'supplier', country: 'in', default_currency: 'INR', aliases: 'KPT, Krishna P., KPT', notes: '' });
  assert.ok('row' in ok);
  const { name, kind, country, default_currency, aliases, notes } = ok.row;   // SUP-13 adds optional details (all blank here)
  assert.deepEqual({ name, kind, country, default_currency, aliases, notes }, { name: 'Krishna Pharma', kind: 'supplier', country: 'IN', default_currency: 'INR', aliases: ['KPT', 'Krishna P.'], notes: null });
  assert.ok('error' in validateSupplier({ name: ' ', kind: 'supplier', country: 'IN', default_currency: 'INR', aliases: '', notes: '' }));
  assert.ok('error' in validateSupplier({ name: 'X', kind: 'boss', country: 'IN', default_currency: 'INR', aliases: '', notes: '' }));
  assert.ok('error' in validateSupplier({ name: 'X', kind: 'supplier', country: 'IND', default_currency: 'INR', aliases: '', notes: '' }));
  assert.ok('error' in validateSupplier({ name: 'X', kind: 'supplier', country: 'IN', default_currency: 'USD', aliases: '', notes: '' }));
  for (const k of ['supplier', 'india_partner', 'alibaba', 'other']) assert.ok(SUPPLIER_KINDS.some((x) => x.key === k), k);   // SUP-13 adds manufacturer and courier
});

test('SUP-12 AC1: a Suppliers page (linked from Purchases), and "+ New supplier" on New purchase that picks the new one', () => {
  assert.match(read('app/(app)/purchases/page.tsx'), /href="\/suppliers"/);
  const page = read('app/(app)/suppliers/page.tsx');
  assert.match(page, /NewSupplierForm/);
  const form = read('app/(app)/purchases/new/PurchaseForm.tsx');
  assert.match(form, /\+ New supplier/);
  assert.match(form, /setVendorId\(v\.id\)/);
});

test('SUP-12 AC3: only admins see Edit (switch off instead of delete)', () => {
  const page = read('app/(app)/suppliers/[id]/page.tsx');   // SUP-13: Edit is on the supplier's own page
  assert.match(page, /isAdmin\(me\) && <EditSupplier/);
  assert.match(read('app/(app)/suppliers/forms.tsx'), /Active \(shown on New purchase\)/);
  assert.doesNotMatch(read('app/(app)/suppliers/actions.ts'), /\.delete\(/);
});

// ---------------------------------------------------------------- SHP-09: deleting a box needs the super admin's approval
test('SHP-09 AC1: no screen deletes a box directly', () => {
  for (const f of files('app')) {
    if (!/\.(ts|tsx)$/.test(f)) continue;
    assert.doesNotMatch(read(f), /from\('shipments'\)\.delete\(/, f);
  }
  assert.match(read('app/(app)/purchases/actions.ts'), /discard_new_shipment/);
});

test('SHP-09 AC1/AC2: the box page asks to delete (with a reason) and shows the super admin Approve / Reject', () => {
  const page = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(page, /<DeleteBox/);
  const c = read('app/(app)/shipments/[id]/DeleteBox.tsx');
  for (const s of ['Ask to delete', 'Reason *', 'Approve: delete box', 'Reject: keep it', 'Withdraw request', 'Waiting for the super admin']) assert.ok(c.includes(s), s);
  const a = read('app/(app)/shipments/actions.ts');
  for (const rpc of ['request_shipment_deletion', 'decide_shipment_deletion', 'cancel_shipment_deletion']) assert.match(a, new RegExp(rpc));
});

test('SHP-09 AC3: the Shipments list shows boxes waiting for deletion approval', () => {
  const page = read('app/(app)/shipments/page.tsx');
  assert.match(page, /Deletion requested/);
  assert.match(page, /Waiting for your approval to delete/);
});

test('Guide and requirements describe suppliers and box deletion', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['SUP-12', 'SHP-09']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(g, new RegExp(id)); }
});
