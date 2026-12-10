import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortForRecount, type InventoryRow } from '../lib/inventory.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const row = (o: Partial<InventoryRow>): InventoryRow => ({ name: 'X', stock: 1, counted: 1, counted_on: null, received_since: 0, reorder_level: null, reorder_qty: null, on_order_ref: null, ...o });

// ---------------------------------------------------------------- INV-10: set the reorder level from the Inventory list
test('INV-10 AC1: an admin sets the reorder level and quantity on each row of the Inventory list', () => {
  const page = read('app/(app)/inventory/page.tsx');
  assert.match(page, /isAdmin\(me\) \? <ReorderCell product=\{r\.product_id\} level=\{r\.reorder_level\} qty=\{r\.reorder_qty\} \/>/);
  const forms = read('app/(app)/inventory/forms.tsx');
  assert.match(forms, /export function ReorderCell/);
  // same save (and the same checks) as the product page's Reorder settings
  assert.match(forms, /function ReorderCell[\s\S]*useActionState\(setReorder, null\)/);
  assert.match(read('app/(app)/inventory/[id]/page.tsx'), /<ReorderForm product=\{id\}/);
});

test('INV-10 AC2: others still see the reorder level read-only', () => {
  assert.match(read('app/(app)/inventory/page.tsx'), /: \(r\.reorder_level \?\? <span className="text-slate-400">—<\/span>\)/);
});

// ---------------------------------------------------------------- INV-11: oldest count first
test('INV-11 AC1: never-counted products come first, then the oldest count, newest last; ties in CAE ID order', () => {
  const rows = [
    row({ name: 'new', cae_code: 'CAE-00001', counted_on: '2026-12-08' }),
    row({ name: 'old', cae_code: 'CAE-00002', counted_on: '2026-11-01' }),
    row({ name: 'never-b', cae_code: 'CAE-00009', counted: null }),
    row({ name: 'mid-b', cae_code: 'CAE-00007', counted_on: '2026-11-20' }),
    row({ name: 'mid-a', cae_code: 'CAE-00003', counted_on: '2026-11-20' }),
    row({ name: 'never-a', cae_code: 'CAE-00004', counted: null }),
  ];
  assert.deepEqual(sortForRecount(rows).map((r) => r.name), ['never-a', 'never-b', 'old', 'mid-a', 'mid-b', 'new']);
  assert.equal(rows[0].name, 'new', 'does not change the list it is given');
});

test('INV-11 AC2: the Inventory list uses that order', () => {
  assert.match(read('app/(app)/inventory/page.tsx'), /sortForRecount\(filterInventory\(all/);
});

test('INV-10 / INV-11: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['INV-10', 'INV-11']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
