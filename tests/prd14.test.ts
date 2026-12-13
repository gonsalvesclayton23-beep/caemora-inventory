import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// PRD-14: the products catalogue loaded from the GOEN-PMS sheet. The loading itself is tested in supabase/tests/catalogue_sheet.sql.
const read = (f: string) => readFileSync(f, 'utf8');
const update = () => read('supabase/updates/2026-12-12_catalogue_sheet.sql');
const sheetRows = () => JSON.parse(update().split('$rows$')[1]) as Record<string, any>[];

test('PRD-14 AC1: rows are matched to existing products by FNSKU, ASIN, then name (not the old app ID); history stays linked', () => {
  const m = read('supabase/migrations/20261212000043_catalogue_sheet.sql');
  assert.match(m, /upper\(l\.fnsku\) = upper\(r ->> 'fnsku'\)/);
  assert.match(m, /upper\(l\.asin\) = upper\(r ->> 'asin'\)/);
  assert.match(m, /product_key\(p\.name\) = product_key\(r ->> 'child'\)/);
  assert.doesNotMatch(m, /select p\.id from products p where p\.cae_code = r ->> 'cid'/);
  const first = sheetRows()[0];
  assert.deepEqual([first.cid, first.parent, first.child, first.fnsku], ['CAE-00001', 'Cello Pen', 'Cello-Gripper 0.5mm - Black -X10', 'X002GU0HQR']);
});

test('PRD-14 AC2: CAE-00005 is on two rows (two Amazon listings, one product); 47 rows, 46 products', () => {
  const rows = sheetRows();
  assert.equal(rows.length, 47);
  assert.equal(new Set(rows.map((r) => r.cid)).size, 46);
  assert.deepEqual(rows.filter((r) => r.cid === 'CAE-00005').map((r) => [r.asin, r.fnsku]), [['B081QY84M2', 'X002PXPSXR'], ['B010V82ZD0', 'X002QLMM0F']]);
});

test('PRD-14 AC3: each row carries its costs (₹, or £ where the sheet says GBP) and Amazon fees at £1 = ₹118', () => {
  const rows = sheetRows();
  for (const r of rows) {
    for (const k of ['product_cost', 'courier_cost', 'selling_price', 'referral_pct', 'fba_fee', 'promo']) assert.equal(typeof r[k], 'number', `${r.cid} ${k}`);
    assert.equal(r.fx_rate, 118);
  }
  const scrub = rows.find((r) => r.cid === 'CAE-00002')!;
  assert.deepEqual([scrub.product_cost, scrub.product_cost_currency, scrub.courier_cost], [3.24, 'GBP', 0]);
  const pen = rows[0];
  assert.deepEqual([pen.product_cost, pen.product_cost_currency, pen.courier_cost, pen.selling_price, pen.referral_pct, pen.fba_fee], [80, 'INR', 55, 4.5, 8, 1.67]);
});

test('PRD-14 AC4: everything else is switched off (kept) and its margin lines removed, with a backup first', () => {
  const u = update();
  assert.ok(u.indexOf('margin_products_backup_20261212') < u.indexOf("select import_catalogue('GOE'"));
  assert.match(u, /margin_lines_backup_20261212/);
  assert.match(u, /\]\$rows\$::jsonb, true\);/);
  assert.match(u, /update products set active = false/);
});

test('PRD-14 AC5: IDs are written CAE-00001; the notice shows the new format', () => {
  assert.match(read('supabase/migrations/20261212000043_catalogue_sheet.sql'), /'CAE-' \|\| lpad\(p_n::text, 5, '0'\)/);
  assert.match(read('app/(app)/products/NewProductForm.tsx'), /CAE-00048/);
});

test('PRD-14 AC6: Products catalogue shows and searches the parent; + New product takes an optional parent and Amazon SKU', () => {
  // Changed 21 Dec 2026 by PRD-26: the catalogue table moved into CatalogueTable.tsx (parents with their variants folded under them)
  const p = read('app/(app)/products/page.tsx');
  assert.match(read('app/(app)/products/CatalogueTable.tsx'), /<th>Parent<\/th>/);
  assert.match(p, /parent_name\.ilike/);
  const f = read('components/NewProductFields.tsx');   // shared by every place a product is created (PRD-16)
  assert.match(f, /Parent \(brand \/ range, optional\)/);
  assert.match(f, /Amazon SKU \(optional\)/);
  const a = read('app/(app)/products/actions.ts');
  // changed by PRD-21 (15 Dec 2026): the parent is saved with the existing parent's spelling when it matches one
  assert.match(a, /parent_name: await canonicalParent\(input\.parent\)/);
  assert.match(a, /fnsku, asin, sku \}/);
});

test('PRD-14: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| PRD-14 \|/); assert.match(r, /### PRD-14/); assert.match(g, /PRD-14/);
});
