import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupVariants, parsePackSize, variantCosts, variantName } from '../lib/variants.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PRD-22: packs of one product kept together
test('PRD-22 AC1: a pack is named after its single product and starts at N × its cost and courier', () => {
  assert.equal(variantName('Colgate dental floss 50m', 2), 'Colgate dental floss 50m - Pack of 2');
  assert.equal(variantName('Colgate dental floss 50m (pack of 1)', 3), 'Colgate dental floss 50m - Pack of 3', 'a "(pack of 1)" on the single is dropped');
  assert.deepEqual(variantCosts({ agreed_unit_price: 155, agreed_price_currency: 'INR', agreed_courier_per_unit: 15.5, agreed_courier_currency: 'INR' }, 3),
    { agreed_unit_price: 465, agreed_price_currency: 'INR', agreed_courier_per_unit: 46.5, agreed_courier_currency: 'INR', agreed_courier_from: null });
  assert.deepEqual(parsePackSize('4'), { n: 4 });
  assert.deepEqual(parsePackSize('1'), { error: 'A pack is 2 to 100 of the single product.' });
  assert.deepEqual(parsePackSize('2.5'), { error: 'A pack is 2 to 100 of the single product.' });
  const a = read('app/(app)/products/editActions.ts');
  assert.match(a, /export async function createVariant/);
  // Changed 21 Dec 2026 by PRD-24: a variant is named (Pack of 2, Blue …) and its pack size is optional
  assert.match(a, /variant_of: base\.id, variant_label: label, pack_size: pack/);
  assert.match(a, /parent_name: base\.parent_name/);
});

test('PRD-22 AC2: the product page lists its packs and adds one; a pack links back to its single product', () => {
  const p = read('app/(app)/products/[id]/page.tsx');
  // Changed 21 Dec 2026 by PRD-24: "Variants (packs)" became "Variants", each named and shown with its lettered CAE ID
  assert.match(p, /<h2 className="font-semibold">Variants<\/h2>/);
  assert.match(p, /<AddVariantForm/);
  assert.match(p, /Variant <b>\{p\.variant_label\}<\/b>/);
  assert.match(read('app/(app)/products/[id]/forms.tsx'), /export function AddVariantForm/);
});

test('PRD-22 AC3: on Products catalogue each pack sits under its single product, smallest first', () => {
  const rows = [
    { id: 1, cae_code: 'CAE-00001', variant_of: null, pack_size: null },
    { id: 2, cae_code: 'CAE-00002', variant_of: null, pack_size: null },
    { id: 9, cae_code: 'CAE-00009', variant_of: 1, pack_size: 3 },
    { id: 8, cae_code: 'CAE-00008', variant_of: 1, pack_size: 2 },
    { id: 7, cae_code: 'CAE-00007', variant_of: 5, pack_size: 2 },   // its single product isn't in the list: stays where it is
  ];
  assert.deepEqual(groupVariants(rows).map((r) => r.id), [1, 8, 9, 2, 7]);
  // Changed 21 Dec 2026 by PRD-26: the catalogue folds each parent's variants under it (catalogueTree, in letter order)
  const page = read('app/(app)/products/page.tsx');
  assert.match(page, /catalogueTree\(/);
  assert.match(read('app/(app)/products/CatalogueTable.tsx'), /↳ \{p\.variant_label\}/);
  assert.match(page, /variant_of, variant_label, variant_seq/);
});

test('PRD-22: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| PRD-22 \|/); assert.match(r, /### PRD-22/); assert.match(g, /PRD-22/);
  assert.match(read('supabase/updates/2026-12-16_variants_tracking.sql'), /add column variant_of bigint references products/);
});
