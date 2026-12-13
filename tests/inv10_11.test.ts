import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sortForRecount, type InventoryRow } from '../lib/inventory.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const row = (o: Partial<InventoryRow>): InventoryRow => ({ name: 'X', stock: 1, counted: 1, counted_on: null, received_since: 0, reorder_level: null, reorder_qty: null, on_order_ref: null, ...o });

// ---------------------------------------------------------------- INV-10: set reorder levels on their own page
// Changed 10 Dec: the editable boxes were on every row of the Inventory list, which Clayton found misleading.
// The list now only shows stock; admins press Set reorder levels to open a separate page.
test('INV-10 AC1: an admin presses Set reorder levels on Inventory and sets each product\'s level and order quantity on that page', () => {
  const page = read('app/(app)/inventory/page.tsx');
  assert.match(page, /isAdmin\(me\) && <Link href="\/inventory\/levels"[^>]*>Set reorder levels<\/Link>/);
  const levels = read('app/(app)/inventory/levels/page.tsx');
  assert.match(levels, /if \(!isAdmin\(me\)\) redirect\('\/inventory'\)/);
  assert.match(levels, /<ReorderCell product=\{r\.product_id\} level=\{r\.reorder_level\} qty=\{r\.reorder_qty\} \/>/);
  assert.match(levels, /Reorder level<\/strong>: when stock at home is at or below this number/);
  assert.match(levels, /Order quantity<\/strong>: how many to buy/);
  // same save (and the same checks) as the product page's Reorder settings
  assert.match(read('app/(app)/inventory/forms.tsx'), /function ReorderCell[\s\S]*useActionState\(setReorder, null\)/);
  assert.match(read('app/(app)/inventory/[id]/page.tsx'), /<ReorderForm product=\{id\}/);
});

test('INV-10 AC2: the Inventory list only shows the reorder level (no boxes), for everyone', () => {
  const page = read('app/(app)/inventory/page.tsx');
  // INV-13 (20 Dec 2026): the level now reads "Reorder at 50 · order 300" (reorderAtText); still text, no boxes
  assert.match(page, /\{reorderAtText\(r\)\}/);
  assert.doesNotMatch(page, /<input[^>]*reorder/i);
  assert.doesNotMatch(page, /ReorderCell/);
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

// ---------------------------------------------------------------- INV-12: Reorder (urgent) first
test('INV-12 AC1: products at Reorder come first, then never counted, then the rest oldest count first', () => {
  const rows = [
    row({ name: 'ok-old', cae_code: 'CAE-00001', counted_on: '2026-11-01', stock: 50, reorder_level: 10 }),
    row({ name: 'never', cae_code: 'CAE-00002', counted: null }),
    row({ name: 'reorder-new', cae_code: 'CAE-00003', counted_on: '2026-12-08', stock: 5, reorder_level: 10 }),
    row({ name: 'ok-new', cae_code: 'CAE-00004', counted_on: '2026-12-08' }),
    row({ name: 'reorder-old', cae_code: 'CAE-00005', counted_on: '2026-11-20', stock: 10, reorder_level: 10 }),
    row({ name: 'on-order', cae_code: 'CAE-00006', counted_on: '2026-11-25', stock: 2, reorder_level: 10, on_order_ref: 'PO-1' }),
  ];
  assert.deepEqual(sortForRecount(rows).map((r) => r.name), ['reorder-old', 'reorder-new', 'never', 'ok-old', 'on-order', 'ok-new']);
});

test('INV-10 / INV-11 / INV-12: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['INV-12']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});

test('INV-10 / INV-11: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['INV-10', 'INV-11']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
