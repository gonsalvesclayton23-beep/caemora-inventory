import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogueTree, packFromLabel, parseVariantLabel, parseVariantList, variantCode, variantLetters, variantProductName, variantStartCosts } from '../lib/variants.ts';
import { categoryChoices, STARTING_CATEGORIES, validateCategoryLabel } from '../lib/categories.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const migration = read('supabase/migrations/20261221000054_categories_variants.sql');

// ---------------------------------------------------------------- PRD-23 product categories
test('PRD-23 AC1: the catalogue starts with the 41 categories, in the order given', () => {
  assert.equal(STARTING_CATEGORIES.length, 41);
  assert.equal(STARTING_CATEGORIES[0], 'Electronics');
  assert.equal(STARTING_CATEGORIES[40], 'Other / Miscellaneous');
  for (const c of STARTING_CATEGORIES) assert.ok(migration.includes(`'${c}'`), `${c} is seeded`);
  assert.match(migration, /create table product_categories/);
});

test('PRD-23 AC2: every new product has a category; a variant has its parent\'s', () => {
  const a = read('app/(app)/products/actions.ts');
  assert.match(a, /if \(!Number\.isInteger\(categoryId\) \|\| categoryId <= 0\) return \{ error: 'Choose a category\.' \}/);
  assert.match(a, /product_category_id: categoryId/);
  const f = read('components/NewProductFields.tsx');
  assert.match(f, /Category \*/);
  assert.match(f, /categoryChoices\(cats\)/);
  assert.match(migration, /new\.product_category_id := base\.product_category_id/);
  assert.match(read('app/(app)/products/[id]/forms.tsx'), /\(its parent product&apos;s\)/);
  // switched-off categories aren't offered for new products, but a product keeps its own
  const all = [{ id: 1, label: 'B', active: true, sort_order: 20 }, { id: 2, label: 'A', active: false, sort_order: 10 }, { id: 3, label: 'C', active: true, sort_order: 10 }];
  assert.deepEqual(categoryChoices(all).map((c) => c.id), [3, 1]);
  assert.deepEqual(categoryChoices(all, 2).map((c) => c.id), [2, 3, 1]);
});

test('PRD-23 AC3: only the super admin adds, renames or switches off a category; names are not repeated', () => {
  assert.deepEqual(validateCategoryLabel('  Drones ', [{ id: 1, label: 'Electronics' }]), { label: 'Drones' });
  assert.deepEqual(validateCategoryLabel('electronics', [{ id: 1, label: 'Electronics' }]), { error: '"Electronics" is already a category.' });
  assert.deepEqual(validateCategoryLabel('Electronics', [{ id: 1, label: 'Electronics' }], 1), { label: 'Electronics' }, 'renaming itself is fine');
  assert.deepEqual(validateCategoryLabel(' ', []), { error: 'Enter the category name.' });
  assert.match(migration, /for insert to authenticated with check \(is_super_admin\(\)\)/);
  assert.match(read('app/(app)/products/categoryActions.ts'), /isSuperAdmin\(me\) \? null : \{ error: 'Only the super admin can change the categories\.' \}/);
  const page = read('app/(app)/products/categories/page.tsx');
  assert.match(page, /\{boss && <AddCategoryForm \/>\}/);
});

test('PRD-23 AC4: Products catalogue shows each product\'s category and filters by it', () => {
  const page = read('app/(app)/products/page.tsx');
  assert.match(page, /query = query\.eq\('product_category_id', categoryId\)/);
  assert.match(page, /All categories/);
  assert.match(page, /href="\/products\/categories"/);
  assert.match(read('app/(app)/products/CatalogueTable.tsx'), /<th>Category<\/th>/);
});

// ---------------------------------------------------------------- PRD-24 parent and variants
test('PRD-24 AC1: a variant keeps its parent\'s CAE ID with a letter, A, B, C … in the order added', () => {
  assert.deepEqual([1, 2, 26, 27, 28, 52, 53].map(variantLetters), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
  assert.equal(variantCode('CAE-00001', 1), 'CAE-00001-A');
  assert.equal(variantCode('CAE-00001', 3), 'CAE-00001-C');
  assert.match(migration, /next_variant_seq = next_variant_seq \+ 1/);
  assert.match(migration, /new\.cae_code := base\.cae_code \|\| '-' \|\| variant_letters\(new\.variant_seq\)/);
  // created with the new product, in the order typed
  assert.deepEqual(parseVariantList('Pack of 2, pack of 2,\nBlue , '), { labels: ['Pack of 2', 'Blue'] });
  const a = read('app/(app)/products/actions.ts');
  assert.match(a, /for \(const label of variants\.labels\)/);
  assert.match(read('components/NewProductFields.tsx'), /aria-label="Variants"/);
});

test('PRD-24 AC2: the parent keeps its CAE ID and no ID ever changes; a product can\'t move to another parent', () => {
  assert.match(migration, /CAE ID can''t be changed/);
  assert.match(migration, /can''t move to another parent/);
});

test('PRD-24 AC3: a discontinued or removed variant keeps its letter, which is never given again', () => {
  assert.match(migration, /next_variant_seq integer not null default 0/);
  assert.match(migration, /new\.next_variant_seq < old\.next_variant_seq/);
  assert.match(read('app/(app)/products/[id]/page.tsx'), /\(discontinued\)/);
});

test('PRD-24 AC4: each variant is named, once per parent; there is no variant of a variant', () => {
  assert.deepEqual(parseVariantLabel('  Pack   of 2 '), { label: 'Pack of 2' });
  assert.deepEqual(parseVariantLabel(''), { error: 'Name the variant (e.g. Pack of 2, Blue, 500 ml).' });
  assert.match(migration, /already has a variant/);
  assert.match(migration, /variant of a variant/);
  assert.match(read('app/(app)/products/editActions.ts'), /This is already a variant: add variants on its parent product\./);
});

test('PRD-24 AC5: each variant has its own name, barcode, listings and prices, starting from its parent\'s cost × the units in it', () => {
  assert.equal(variantProductName('Pilot G2 pen (pack of 1)', 'Pack of 10'), 'Pilot G2 pen - Pack of 10');
  assert.deepEqual([packFromLabel('Pack of 3'), packFromLabel('3 pack'), packFromLabel('3-pack'), packFromLabel('x6'), packFromLabel('Set of 4'), packFromLabel('Blue')], [3, 3, 3, 6, 4, null]);
  const base = { agreed_unit_price: 20, agreed_price_currency: 'INR', agreed_courier_per_unit: 2, agreed_courier_currency: 'INR' };
  assert.equal(variantStartCosts(base, 'Pack of 10').agreed_unit_price, 200);
  assert.equal(variantStartCosts(base, 'Blue').agreed_unit_price, 20);
  assert.equal(variantStartCosts(base, 'Bundle', 5).agreed_courier_per_unit, 10);
  assert.match(migration, /add column barcode text/);
  const f = read('app/(app)/products/[id]/forms.tsx');
  assert.match(f, /name="barcode"/);
  assert.match(f, /export function AddVariantForm/);
});

// ---------------------------------------------------------------- PRD-25 purchases are of the parent
test('PRD-25 AC1: New purchase finds parent products only; a variant is refused (its FNSKU/ASIN finds its parent)', () => {
  // Changed 19 Dec 2026 by PUR-21: Clayton wants a variant made in the catalogue to be bought directly, so it is found and saved
  // as itself (tests/pur21_25.test.ts). What is left of PRD-25: the old rule is gone from the search, the save and the database.
  const a = read('app/(app)/purchases/actions.ts');
  assert.doesNotMatch(a, /is a variant: buy its parent product/);
  assert.match(read('supabase/migrations/20261224000062_purchase_entry.sql'), /drop trigger if exists a3_parent_only/);
  assert.match(migration, /Buy the parent product \(the single unit\), not a variant/, 'the 21 Dec migration itself is unchanged');
});

// ---------------------------------------------------------------- PRD-26 hierarchical catalogue
test('PRD-26 AC1: the catalogue shows parents with their variants folded under them, opened with a toggle', () => {
  const rows = [
    { id: 1, variant_of: null, variant_seq: null }, { id: 4, variant_of: 1, variant_seq: 2 }, { id: 3, variant_of: 1, variant_seq: 1 },
    { id: 2, variant_of: null, variant_seq: null }, { id: 9, variant_of: 7, variant_seq: 1 },
  ];
  assert.deepEqual(catalogueTree(rows).map((t) => [t.row.id, t.variants.map((v) => v.id)]), [[1, [3, 4]], [2, []], [9, []]]);
  const t = read('app/(app)/products/CatalogueTable.tsx');
  assert.match(t, /aria-expanded=\{open\}/);
  assert.match(t, /\{open \? '▾' : '▸'\} \{count\} variant/);
  assert.match(t, /useState<Set<number>>\(\(\) => new Set\(openAll \?/);
});

test('PRD-26 AC2: when searching, a match shows with its parent and the parent\'s variants, opened', () => {
  const page = read('app/(app)/products/page.tsx');
  assert.match(page, /\.or\(`id\.in\.\(\$\{parents\.join\(','\)\}\),variant_of\.in\.\(\$\{parents\.join\(','\)\}\)`\)/);
  assert.match(page, /openAll=\{searching\}/);
});

test('PRD-26 AC3: stock is kept per variant (each is its own line on Inventory)', () => {
  assert.doesNotMatch(read('app/(app)/inventory/page.tsx'), /variant_of/);
  assert.match(read('supabase/tests/categories_variants.sql'), /PRD-26 AC3/);
});

test('PRD-23..26: guide, requirements and the SQL update', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PRD-23', 'PRD-24', 'PRD-25', 'PRD-26']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(r, new RegExp(`### ${id}`)); assert.match(g, new RegExp(id)); }
  assert.ok(read('supabase/updates/2026-12-21_categories_variants.sql').includes(migration.trim().split('\n').slice(-3).join('\n')));
});
