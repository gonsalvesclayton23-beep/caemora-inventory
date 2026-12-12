// PRD-10 (4 Dec 2026): products are chosen from the catalogue everywhere, and every product has a CAE ID. Clayton's answers:
// New purchase and Product margins search the catalogue, or create a product after a notice that it goes into the catalogue
// (with its CAE ID); existing margin lines link automatically, the rest "Not linked"; existing CAE IDs on margin lines don't change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNotice } from '../lib/catalogue.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('PRD-10 AC2: one product picker: name, CAE ID, FNSKU or ASIN; catalogue products only', () => {
  const p = read('components/ProductPicker.tsx');
  assert.match(p, /searchCatalogue\(/);
  assert.doesNotMatch(p, /<datalist/, 'no free-typed names');
  const a = read('app/(app)/products/actions.ts');
  assert.match(a, /cae_code\.ilike/);
  assert.match(a, /fnsku\.ilike/);
});

test('PRD-10 AC3: Returns and Losses choose the product with the picker', () => {
  assert.match(read('app/(app)/returns/forms.tsx'), /<ProductPicker/);
  assert.doesNotMatch(read('app/(app)/returns/forms.tsx'), /name="product_text"/);
  assert.match(read('app/(app)/returns/actions.ts'), /Choose the product from the catalogue/);
  const loss = read('app/(app)/losses/LossForm.tsx');
  assert.match(loss, /<ProductPicker/);
  assert.doesNotMatch(loss, /<datalist/);
});

test('PRD-10 AC4: creating a product (New purchase, Product margins) first says it goes into the catalogue, with its CAE ID', () => {
  assert.equal(createNotice('Rat traps (pack of 6)', 'CAE0281'), 'This will create "Rat traps (pack of 6)" in the product catalogue with ID CAE0281. Continue?');
  assert.match(read('components/ProductPicker.tsx'), /createNotice\(/);
  assert.match(read('components/ProductPicker.tsx'), /confirm\(/);
  // changed by PUR-16 (16 Dec 2026): New purchase no longer creates products; they are added in the Products catalogue first
  assert.doesNotMatch(read('app/(app)/purchases/new/PurchaseForm.tsx'), /createNotice\(/);
  assert.match(read('app/(app)/margins/ProductForm.tsx'), /<ProductPicker[^>]*allowCreate/);
});

test('PRD-10 AC5/AC6: a margin line shows its product\'s CAE ID; an old one not linked says so', () => {
  const f = read('app/(app)/margins/ProductForm.tsx');
  assert.match(f, /Not linked/);
  assert.match(read('app/(app)/margins/actions.ts'), /Choose the catalogue product/);
});

test('PRD-10 AC1: the CAE ID shows on Products', () => {
  assert.match(read('app/(app)/products/page.tsx'), /cae_code/);
});
