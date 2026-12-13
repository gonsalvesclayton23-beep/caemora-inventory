import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankParents } from '../lib/catalogue.ts';
import { filterInventory, type InventoryRow } from '../lib/inventory.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PRD-18: parents already in the catalogue, as you type
test('PRD-18 AC1: typing "b" in Parent lists the parents already used (Bread first), once each, with their product count', () => {
  const parents = ['Bread', 'bread ', 'Bakery Co', 'Cello Pen', 'Colgate', 'Bread', 'Tiger Balm', null];
  assert.deepEqual(rankParents(parents, 'b'), [
    { parent: 'Bakery Co', products: 1 }, { parent: 'Bread', products: 3 }, { parent: 'Tiger Balm', products: 1 }]);
  assert.deepEqual(rankParents(parents, 'col'), [{ parent: 'Colgate', products: 1 }]);
  assert.deepEqual(rankParents(parents, ''), [{ parent: 'Bakery Co', products: 1 }, { parent: 'Bread', products: 3 }, { parent: 'Cello Pen', products: 1 }, { parent: 'Colgate', products: 1 }, { parent: 'Tiger Balm', products: 1 }]);
});

test('PRD-18 AC2: the Parent field on every new-product form shows them; choosing one fills it in', () => {
  // changed by PRD-21 (15 Dec 2026): Parent is now a list of the parents already there plus "+ New parent…", which is checked
  // against them as it is typed (ParentField); choosing one still fills it in
  const f = read('components/NewProductFields.tsx');
  assert.match(f, /<ParentField [^>]*onChange=\{\(parent\) => set\(\{ \.\.\.v, parent \}\)\}/);
  assert.match(read('components/ParentField.tsx'), /onChange\(e\.target\.value\)/);
  assert.match(read('app/(app)/products/actions.ts'), /export async function searchParents/);
  // the same fields are used on Products catalogue and when creating from Product margins / the product picker
  assert.match(read('app/(app)/products/NewProductForm.tsx'), /<NewProductFields/);
  assert.match(read('components/ProductPicker.tsx'), /<NewProductFields/);
});

// ---------------------------------------------------------------- INV-09: CAE ID in Inventory
const row = (o: Partial<InventoryRow>): InventoryRow => ({ name: 'X', stock: 1, counted: 1, counted_on: null, received_since: 0, reorder_level: null, reorder_qty: null, on_order_ref: null, ...o });

test('INV-09 AC1: Inventory, the count sheet, the reorder list and a product\'s page show the CAE ID beside the product, in CAE ID order', () => {
  for (const f of ['app/(app)/inventory/page.tsx', 'app/(app)/inventory/count/CountSheet.tsx', 'app/(app)/inventory/reorder/page.tsx']) {
    assert.match(read(f), /<th>CAE ID<\/th><th>Product<\/th>/, f);
    // Changed 21 Dec 2026 by PRD-27: the CAE ID is shown with <CaeCode> (a variant's in amber; "—" when there is none)
    assert.match(read(f), /<CaeCode code=\{r\.cae_code\} \/>/, f);
  }
  assert.match(read('app/(app)/inventory/[id]/page.tsx'), /row\.cae_code/);
  for (const f of ['app/(app)/inventory/page.tsx', 'app/(app)/inventory/count/page.tsx', 'app/(app)/inventory/reorder/page.tsx']) assert.match(read(f), /order\('cae_code'\)/, f);
});

test('INV-09 AC2: searching Inventory finds a product by its CAE ID or parent too', () => {
  const rows = [row({ name: 'Cello-Gripper 0.5mm', cae_code: 'CAE-00001', parent_name: 'Cello Pen' }), row({ name: 'Vicks Inhaler', cae_code: 'CAE-00046', parent_name: 'Vicks' })];
  assert.deepEqual(filterInventory(rows, { q: 'cae-00046' }).map((r) => r.name), ['Vicks Inhaler']);
  assert.deepEqual(filterInventory(rows, { q: 'cello pen' }).map((r) => r.name), ['Cello-Gripper 0.5mm']);
  assert.match(read('app/(app)/inventory/count/CountSheet.tsx'), /r\.cae_code, r\.parent_name/);
});

test('PRD-18 / INV-09: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PRD-18', 'INV-09']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});

// ---------------------------------------------------------------- LC-06: Landed cost tab removed
test('LC-06 AC1: no Landed cost tab, page or export; product names on the catalogue no longer link to it', async () => {
  const { existsSync } = await import('node:fs');
  const { NAV } = await import('../lib/nav.ts');
  assert.ok(!NAV.some((n) => n.href === '/landed-cost' || n.label === 'Landed cost'));
  assert.ok(!existsSync('app/(app)/landed-cost'));
  assert.doesNotMatch(read('app/(app)/products/page.tsx'), /landed-cost/);
});

test('LC-06 AC2: landed cost is still worked out for Product margins; guide and requirements', () => {
  assert.match(read('lib/margin.ts'), /landed/);
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| LC-06 \|/); assert.match(r, /### LC-06/); assert.match(g, /LC-06/);
});
