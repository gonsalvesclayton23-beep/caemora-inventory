import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDetails, parseListing, LISTING_CHANNELS } from '../lib/productEdit.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const page = () => read('app/(app)/products/[id]/page.tsx');
const forms = () => read('app/(app)/products/[id]/forms.tsx');
const actions = () => read('app/(app)/products/editActions.ts');

// ---------------------------------------------------------------- PRD-19: open a product from the catalogue and edit it
test('PRD-19 AC1: each product name on Products catalogue opens its own page', () => {
  // Changed 21 Dec 2026 by PRD-26: the catalogue table moved into CatalogueTable.tsx (parents with their variants folded under them)
  assert.match(read('app/(app)/products/CatalogueTable.tsx'), /<Link href=\{`\/products\/\$\{p\.id\}`\}[^>]*>\{p\.name\}<\/Link>/);
  assert.match(page(), /notFound\(\)/);
  assert.match(page(), /p\.cae_code/);
});

test('PRD-19 AC2: name, parent and notes are edited there (staff); a blank name is refused; duplicates are refused by the database', () => {
  assert.deepEqual(parseDetails({ name: '  Vicks Inhaler  ', parent: ' Vicks ', notes: '' }), { row: { name: 'Vicks Inhaler', parent_name: 'Vicks', notes: null } });
  assert.deepEqual(parseDetails({ name: ' ', parent: '', notes: '' }), { error: 'Enter a product name.' });
  assert.match(actions(), /export async function updateProductDetails/);
  assert.match(actions(), /from\('products'\)\.update\(/);
  assert.match(actions(), /friendlyError/);
  assert.match(forms(), /<DetailsForm|export function DetailsForm/);
});

test('PRD-19 AC3: listings are edited and added (company, channel, FNSKU, ASIN, SKU); an ASIN must be 10 letters and numbers', () => {
  assert.deepEqual(parseListing({ company: 'goe', channel: 'FBA', fnsku: ' x002gu0hqr ', asin: 'b0dfzjvqjn', sku: ' CEL-01 ' }),
    { row: { company_code: 'GOE', channel: 'FBA', fnsku: 'X002GU0HQR', asin: 'B0DFZJVQJN', sku: 'CEL-01' } });
  assert.deepEqual(parseListing({ company: 'GOE', channel: 'FBA', fnsku: '', asin: '12345', sku: '' }), { error: 'An ASIN is 10 letters and numbers, e.g. B0DFZJVQJN' });
  assert.deepEqual(parseListing({ company: '', channel: 'FBA', fnsku: 'X1', asin: '', sku: '' }), { error: 'Choose the company.' });
  assert.deepEqual(parseListing({ company: 'GOE', channel: 'TIKTOK', fnsku: 'X1', asin: '', sku: '' }), { error: 'Choose the channel.' });
  assert.deepEqual(parseListing({ company: 'GOE', channel: 'FBA', fnsku: '', asin: '', sku: '' }), { error: 'Enter an FNSKU, ASIN or SKU.' });
  assert.deepEqual([...LISTING_CHANNELS], ['FBA', 'FBM', 'EBAY', 'ONBUY', 'SHOPIFY', 'OTHER']);
  assert.match(actions(), /export async function saveListing/);
  assert.match(actions(), /from\('listings'\)\.update\(/);
  assert.match(actions(), /from\('listings'\)\.insert\(/);
  assert.match(page(), /<ListingForm/);
});

test('PRD-19 AC4: an admin removes a listing or another SKU; other SKUs are added there (changing one is admin-only)', () => {
  assert.match(actions(), /export async function deleteListing/);
  assert.match(actions(), /export async function saveProductSku/);
  assert.match(actions(), /export async function deleteProductSku/);
  assert.match(actions(), /from\('product_skus'\)\.delete\(\)/);
  assert.match(page(), /admin=\{isAdmin\(me\)\}/);
  assert.match(forms(), /confirm\('Remove this listing\?/);
});

test('PRD-19 AC5: the agreed cost / unit is edited on the page too (admins; a change waits for the super admin)', () => {
  // Changed 24 Dec 2026 by PRD-29: shown locked on the page; the super admin changes it, anyone else on the team asks
  assert.match(page(), /<LockedCost p=\{p as any\}/);
  assert.match(actions(), /revalidatePath\(`\/products\/\$\{/);
});

test('PRD-19 AC6: viewers see the page read-only; it links to the product\'s stock and margin line', () => {
  assert.match(page(), /isStaff\(me\)/);
  assert.match(page(), /href=\{`\/inventory\/\$\{p\.id\}`\}/);
  assert.match(page(), /href=\{`\/margins\/\$\{m\.id\}`\}/);
});

test('MRG-28 AC1: editing a margin line saves its name, ASIN and FNSKU (a comment had swallowed them)', () => {
  const m = read('supabase/migrations/20261215000048_margin_save_fix.sql');
  assert.match(m, /^\s+name = p ->> 'name', asin = p ->> 'asin', fnsku = p ->> 'fnsku',$/m);
  assert.doesNotMatch(m, /--[^\n]*name = p ->> 'name'/);
  assert.equal(read('supabase/updates/2026-12-15_margin_save_fix.sql').includes(m), true);
  assert.match(read('supabase/tests/run.sh'), /margin_save\.sql/);
});

test('PRD-19 / MRG-28: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PRD-19', 'MRG-28', 'PRD-20']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});

// ---------------------------------------------------------------- PRD-20: no Listings column on the catalogue
test('PRD-20 AC1: Products catalogue has no Listings column; listings and other SKUs are on the product\'s page', () => {
  // Changed 21 Dec 2026 by PRD-26: the catalogue table moved into CatalogueTable.tsx (parents with their variants folded under them); PRD-23 added the Category column)
  const p = read('app/(app)/products/page.tsx');
  const t = read('app/(app)/products/CatalogueTable.tsx');
  assert.match(t, /<th>CAE ID<\/th><th>Category<\/th><th>Parent<\/th><th>Product<\/th><th>Last bought<\/th><th className="num">Agreed cost \/ unit<\/th>/);
  assert.doesNotMatch(p + t, /<th>Listings<\/th>/);
  assert.doesNotMatch(p, /p\.listings\.map|product_skus/);
  // the company filter still finds products listed for that company
  assert.match(p, /listings!inner\(company_code\)/);
  assert.match(page(), /<ListingForm/);
  assert.match(page(), /<SkuForm/);
});
