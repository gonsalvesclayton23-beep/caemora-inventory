// PUR-21..PUR-25 (19 Dec 2026). Clayton, after a first real purchase: a variant made in the Products catalogue didn't show on
// New purchase; price and courier should be typed (a figure that isn't the catalogue's flagged, with a reason); a product added
// went to the bottom; problems were shown one at a time; a saved quantity (10 that should be 15) couldn't be corrected.
// Database rules: supabase/tests/pur21_25.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offCatalogue, purchaseProblems } from '../lib/purchaseEntry.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const form = () => read('app/(app)/purchases/new/PurchaseForm.tsx');
const actions = () => read('app/(app)/purchases/actions.ts');
const migration = () => read('supabase/migrations/20261224000062_purchase_entry.sql');
const brush = { agreed_unit_price: 80, agreed_price_currency: 'INR', agreed_courier_per_unit: 10, agreed_courier_currency: 'INR' };
const line = (o: Partial<Parameters<typeof purchaseProblems>[0]['lines'][number]> = {}) =>
  ({ name: 'Brush', qty: 10, price: 80, courier: 10, off: null, reason: '', increase: null, increaseReason: '', ...o });
const base = { invoiceDate: '2026-12-19', newBox: true, destination: 'FBA', amazonShipmentId: 'FBA15ABC', lines: [line()] };

// ---------------------------------------------------------------- PUR-21 variants on New purchase
test('PUR-21 AC1: New purchase finds variants too (by name, parent, CAE ID, FNSKU or ASIN), marked as a variant of their parent', () => {
  const a = actions();
  assert.doesNotMatch(a.slice(a.indexOf('export async function searchProducts'), a.indexOf('export async function checkProductDuplicate')), /\.is\('variant_of', null\)/);
  assert.match(a, /variant_of, variant_label/);
  assert.match(form(), /Variant of \{/);
});

test('PUR-21 AC2: a variant is saved as itself, at its own catalogue cost (no longer refused)', () => {
  assert.doesNotMatch(actions(), /buy its parent product/);
  assert.match(migration(), /drop trigger if exists a3_parent_only on purchase_lines/);
  assert.match(read('supabase/tests/pur21_25.sql'), /PUR-21 AC2/);
});

// ---------------------------------------------------------------- PUR-22 price and courier typed; different = reason + flag
test('PUR-22 AC1: price and courier are boxes filled in from the catalogue, which can be typed over', () => {
  const f = form();
  assert.doesNotMatch(f, /<LockedFigure/);
  assert.match(f, /label="Price\/unit"/);
  assert.match(f, /inputMode="decimal" value=\{l\.unitPrice\}/);
  assert.match(f, /inputMode="decimal" value=\{l\.courierPerUnit\}/);
  assert.equal(offCatalogue(brush, 'INR', 80, 10), null, 'the catalogue figures are as agreed');
});

test('PUR-22 AC2: a figure that is not the catalogue\'s says so and asks for a reason', () => {
  assert.equal(offCatalogue(brush, 'INR', 90, 10), 'Not as agreed in the Products catalogue (₹80.00 + ₹10.00 courier per unit)');
  assert.equal(offCatalogue(brush, 'INR', 80, 12), 'Not as agreed in the Products catalogue (₹80.00 + ₹10.00 courier per unit)');
  assert.equal(offCatalogue(brush, 'GBP', 1, 0.2), 'Not as agreed in the Products catalogue (its agreed cost is in ₹ INR)');
  assert.equal(offCatalogue({ ...brush, agreed_unit_price: null }, 'INR', 80, 10), 'Not as agreed in the Products catalogue (it has no agreed cost)');
  assert.deepEqual(purchaseProblems({ ...base, lines: [line({ price: 90, off: 'Not as agreed…' })] }),
    ['Brush: the price or courier is not as agreed in the Products catalogue: give a reason.']);
  assert.deepEqual(purchaseProblems({ ...base, lines: [line({ price: 90, off: 'Not as agreed…', reason: 'New rate' })] }), []);
  assert.match(form(), /Reason it differs \*/);
});

test('PUR-22 AC3: saved with its reason, the line is flagged "Not as agreed in the catalogue" (and the server checks it too)', () => {
  const a = actions();
  assert.match(a, /offCatalogue\(/);
  assert.match(a, /catalogue_reason: off \? /);
  assert.doesNotMatch(a, /l\.unitPrice = c\.unitPrice/);
  assert.match(migration(), /set_flag\('not_as_agreed', 'warning'/);
  assert.match(read('lib/format.ts'), /not_as_agreed: 'Not as agreed in the catalogue'/);
  assert.match(read('lib/audit.ts'), /not_as_agreed: 'Not as agreed in the catalogue'/);
  assert.match(read('supabase/updates/2026-12-24c_purchase_entry.sql'), /not_as_agreed/);
});

// ---------------------------------------------------------------- PUR-23 new product on top
test('PUR-23 AC1: a product added goes to the top of the list, with the search above it', () => {
  const f = form();
  assert.match(f, /setLines\(\(ls\) => \[\{ key: keyRef\.current\+\+/);
  assert.ok(f.indexOf('<ProductSearch') < f.indexOf('{shown.map((l) =>'), 'the search sits above the products');
});

// ---------------------------------------------------------------- PUR-24 every problem at once
test('PUR-24 AC1: Save purchase lists every problem together', () => {
  const p = purchaseProblems({ invoiceDate: '', newBox: true, destination: 'FBA', amazonShipmentId: ' ',
    lines: [line({ qty: null }), line({ name: 'Paste', price: null, off: 'x' }), line({ name: 'Floss', increase: 'Courier is up', increaseReason: '' })] });
  assert.deepEqual(p, [
    'Enter the invoice date.',
    'Brush: enter the quantity.',
    'Paste: enter the price per unit.',
    'Paste: the price or courier is not as agreed in the Products catalogue: give a reason.',
    'Floss: give a reason for the increase (Courier is up).',
    'An FBA box goes to an Amazon warehouse: enter its Amazon shipment ID (FBA…).',
  ]);
  assert.deepEqual(purchaseProblems({ ...base, destination: '' }), ['Choose the destination: FBA (Amazon warehouse) or FBM (home).']);
  assert.deepEqual(purchaseProblems({ ...base, lines: [] }), ['Add at least one product.']);
  const f = form();
  assert.match(f, /purchaseProblems\(/);
  assert.match(f, /errors\.map\(/);
  assert.match(actions(), /errors: problems/);
});

test('PUR-24 AC2: once saved it lands on Purchases (UI-09), with the new purchase at the top', () => {
  assert.match(actions(), /redirect\(`\/purchases\?month=\$\{input\.month\}&saved=\$\{input\.lines\.length\}`\)/);
  assert.match(form(), /unstable_rethrow\(err\)/);
});

// ---------------------------------------------------------------- PUR-25 correct a saved quantity
test('PUR-25 AC1: every purchase line on Purchases has an Edit button that opens it to correct the quantity', () => {
  const p = read('app/(app)/purchases/page.tsx');
  assert.ok((p.match(/✎ Edit/g) ?? []).length >= 4, 'grouped and plain lists, phone and desktop');
  assert.match(read('app/(app)/purchases/[id]/page.tsx'), /Edit purchase line/);
  assert.match(read('app/(app)/shipments/[id]/ReceiveForm.tsx'), /✎ Edit/);
});

test('PUR-25 AC2: raising Sent on a box raises the purchase line when the line is all in that box', () => {
  assert.match(migration(), /create trigger a0_line_follows_box before update of qty on shipment_items/);
  assert.match(read('supabase/tests/pur21_25.sql'), /PUR-25 AC2/);
});

test('PUR-21..25: guide, requirements and the SQL update', () => {
  const r = read('docs/requirements.md'), g = read('docs/how-it-works.md');
  for (const id of ['PUR-21', 'PUR-22', 'PUR-23', 'PUR-24', 'PUR-25']) {
    assert.match(r, new RegExp(`\\| ${id} \\|`));
    assert.match(r, new RegExp(`### ${id} `));
    assert.match(g, new RegExp(id));
  }
  assert.match(read('supabase/updates/2026-12-24c_purchase_entry.sql'), /a0_line_follows_box/);
});
