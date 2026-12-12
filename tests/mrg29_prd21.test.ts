import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listParents, parentMatches, withoutMarginLine } from '../lib/catalogue.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- MRG-29: catalogue products on Product margins
test('MRG-29 AC1: catalogue products with no margin line are listed on Product margins, in CAE ID order, with Add margin line', () => {
  const products = [{ id: 3, cae_code: 'CAE-00003', name: 'Toy car' }, { id: 1, cae_code: 'CAE-00001', name: 'Cello pen' }, { id: 2, cae_code: 'CAE-00002', name: 'Floss' }];
  assert.deepEqual(withoutMarginLine(products, [2, null]).map((p) => p.id), [1, 3]);
  assert.deepEqual(withoutMarginLine(products, [1, 2, 3]), []);
  const page = read('app/(app)/margins/page.tsx');
  assert.match(page, /withoutMarginLine\(/);
  assert.match(page, /No margin line yet/);
  assert.match(page, /href=\{`\/margins\/new\?product=\$\{p\.id\}`\}/);
  assert.match(page, /from\('products'\)\.select\('id, cae_code, name, parent_name'\)\.eq\('active', true\)/);
});

test('MRG-29 AC2: a product created anywhere shows on Product margins straight away', () => {
  assert.match(read('app/(app)/products/actions.ts'), /revalidatePath\('\/margins'\)/);
  assert.match(read('app/(app)/purchases/actions.ts'), /revalidatePath\('\/margins'\)/);
  assert.match(read('app/(app)/margins/page.tsx'), /export const dynamic = 'force-dynamic'/);
});

// ---------------------------------------------------------------- MRG-30: Cancel on Check a margin
test('MRG-30 AC1: Check a margin has a red Cancel beside Create product in catalogue; it saves nothing and goes back', () => {
  assert.match(read('app/globals.css'), /\.btn-danger \{[^}]*bg-red-600/);
  const f = read('app/(app)/margins/ProductForm.tsx');
  assert.match(f, /className="btn-danger"[^>]*onClick=\{\(\) => router\.push\('\/margins'\)\}>Cancel<\/button>/);
  // it sits in the check bar, next to Create product in catalogue
  const bar = f.slice(f.indexOf('MRG-27 AC3: the verdict'), f.indexOf('{canEdit && !check && ('));
  assert.match(bar, /Create product in catalogue/);
  assert.match(bar, /btn-danger/);
});

// ---------------------------------------------------------------- PRD-21: Parent is a list, with + New parent
test('PRD-21 AC1: Parent lists the parents already in the catalogue (A–Z, once each, with how many products)', () => {
  assert.deepEqual(listParents(['Toys', 'Dental', 'dental ', null, 'Electronics', 'Dental']), [
    { parent: 'Dental', products: 3 }, { parent: 'Electronics', products: 1 }, { parent: 'Toys', products: 1 }]);
  const f = read('components/ParentField.tsx');
  assert.match(f, /<select/);
  assert.match(f, /\+ New parent…/);
  assert.match(read('components/NewProductFields.tsx'), /<ParentField/);
  assert.match(read('app/(app)/products/[id]/forms.tsx'), /<ParentField/);
});

test('PRD-21 AC2: a new parent that matches one already there (capitals, spaces, punctuation, plural, a typo) is pointed out', () => {
  const parents = [{ parent: 'Dental', products: 3 }, { parent: 'Electronics', products: 1 }, { parent: 'Toys', products: 2 }];
  assert.equal(parentMatches(parents, ' dental ').exact?.parent, 'Dental');
  assert.equal(parentMatches(parents, 'Toy').exact?.parent, 'Toys');
  assert.equal(parentMatches(parents, 'electronic').exact?.parent, 'Electronics');
  assert.equal(parentMatches(parents, 'Dentl').exact, null);
  assert.deepEqual(parentMatches(parents, 'Dentl').similar.map((p) => p.parent), ['Dental']);
  assert.deepEqual(parentMatches(parents, 'Elec').similar.map((p) => p.parent), ['Electronics']);
  assert.deepEqual(parentMatches(parents, 'Garden'), { exact: null, similar: [] });
  const f = read('components/ParentField.tsx');
  assert.match(f, /is already a parent/);
  assert.match(f, /Use \{m\.exact\.parent\}/);
  assert.match(f, /Similar parents already there/);
});

test('PRD-21 AC3: saving a parent that matches an existing one uses the existing spelling, so no duplicate parent is made', () => {
  const a = read('app/(app)/products/actions.ts');
  assert.match(a, /export async function canonicalParent/);
  assert.match(a, /parent_name: await canonicalParent\(input\.parent\)/);
  assert.match(read('app/(app)/products/editActions.ts'), /canonicalParent\(/);
});

test('MRG-29 / MRG-30 / PRD-21: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['MRG-29', 'MRG-30', 'PRD-21']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
