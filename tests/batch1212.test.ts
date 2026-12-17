import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankHits } from '../lib/catalogue.ts';
import { cleanSkus, parseUnitCosts } from '../lib/productCost.ts';
import { boxNameTaken, boxNosByMonth } from '../lib/boxflow.ts';
import { payTone, PAID_TONE, LEFT_TONE } from '../lib/payTone.ts';
import { parseCaseFilters } from '../lib/cases.ts';

// 12 Dec 2026 (second batch). Database parts: supabase/tests/costs_boxes.sql.
const read = (f: string) => readFileSync(f, 'utf8');
const hit = (cae_code: string, name: string, parent_name: string | null = null) => ({ id: Number(cae_code.slice(4)), cae_code, name, parent_name });

// ---------------------------------------------------------------- PRD-15: search the catalogue as you type
test('PRD-15 AC1: from the first letter, products already in the catalogue are listed: CAE ID, then names, then parents starting with it', () => {
  const all = [hit('CAE-00030', 'Tiger Balm Red & White -21ml X2', 'Tiger Balm'), hit('CAE-00099', 'Bread loaf', 'Bakery'),
    hit('CAE-00012', 'ENO fruit salt Regular', 'Eno'), hit('CAE-00050', 'Wholemeal', 'Bread Co')];
  // (the database has already kept only products containing what was typed, or with that FNSKU/ASIN; this puts them in order)
  assert.deepEqual(rankHits(all, 'b').map((h) => h.cae_code), ['CAE-00099', 'CAE-00050', 'CAE-00030', 'CAE-00012']);
  assert.deepEqual(rankHits(all, 'bread').map((h) => h.cae_code).slice(0, 2), ['CAE-00099', 'CAE-00050']);
  assert.equal(rankHits(all, '12')[0].cae_code, 'CAE-00012');
  assert.equal(rankHits(all, 'CAE-00012')[0].cae_code, 'CAE-00012');
  const a = read('app/(app)/products/actions.ts');
  assert.match(a, /parent_name\.ilike\.%\$\{safe\}%/);
  assert.match(a, /cae_code\.ilike\.%\$\{safe\}%/);
});

test('PRD-15 AC2: Products catalogue lists matches under the search box as you type; the new-product name shows "Already in the catalogue"', () => {
  assert.match(read('app/(app)/products/page.tsx'), /<CatalogueSearch/);
  const cs = read('app/(app)/products/CatalogueSearch.tsx');
  assert.match(cs, /searchCatalogue\(text\)/);
  assert.match(cs, /Already in the catalogue/);
  assert.match(read('components/NewProductFields.tsx'), /Already in the catalogue:/);
  assert.match(read('app/(app)/purchases/actions.ts'), /parent_name\.ilike/);
});

// ---------------------------------------------------------------- PRD-16: product cost and courier per unit, required
test('PRD-16 AC2: a product can\'t be created without its cost and courier per unit; currency ₹, £, $ or ¥', () => {
  assert.deepEqual(parseUnitCosts({ productCost: '', courierCost: '10' }), { error: 'Enter the product cost per unit.' });
  assert.deepEqual(parseUnitCosts({ productCost: '80', courierCost: '' }), { error: 'Enter the courier cost per unit (0 if there is none).' });
  assert.ok('error' in parseUnitCosts({ productCost: '0', courierCost: '5' }));
  assert.ok('error' in parseUnitCosts({ productCost: '80', courierCost: '-1' }));
  assert.ok('error' in parseUnitCosts({ productCost: '80', productCurrency: 'EUR', courierCost: '5' }));
  assert.deepEqual(parseUnitCosts({ productCost: '₹1,080', productCurrency: 'INR', courierCost: '0', courierCurrency: 'GBP' }),
    { costs: { agreed_unit_price: 1080, agreed_price_currency: 'INR', agreed_courier_per_unit: 0, agreed_courier_currency: 'GBP', agreed_courier_from: null } });
  assert.equal((parseUnitCosts({ productCost: 3.5, productCurrency: 'usd', courierCost: 1 }) as any).costs.agreed_price_currency, 'USD');
  // every place a product is created asks for them
  assert.match(read('app/(app)/products/actions.ts'), /const parsed = parseUnitCosts\(input\);/);
  assert.match(read('app/(app)/purchases/actions.ts'), /const parsed = parseUnitCosts\(input\);/);
  const f = read('components/NewProductFields.tsx');
  assert.match(f, /Product cost per unit/); assert.match(f, /Courier per unit/);
  assert.match(read('components/ProductPicker.tsx'), /<NewProductFields/);
  // changed by PUR-16 (16 Dec 2026): New purchase no longer creates products; they are added in the Products catalogue first
  assert.doesNotMatch(read('app/(app)/purchases/new/PurchaseForm.tsx'), /createProduct\(/);
});

test('PRD-16 AC3: the right-hand column of Products catalogue is the agreed product cost and courier per unit (no "from" month)', () => {
  // Changed 21 Dec 2026 by PRD-26: the catalogue table moved into CatalogueTable.tsx (parents with their variants folded under them)
  const p = read('app/(app)/products/CatalogueTable.tsx');
  // Changed 24 Dec 2026 by PRD-29: the column shows the figures locked (LockedCost), with the form only to set them or ask for a change
  assert.match(p, /<LockedCost p=\{p as any\}/);
  assert.doesNotMatch(p, /RateCardForm/);
  assert.match(p, /Agreed cost \/ unit/);
  const u = read('app/(app)/products/UnitCostForm.tsx');
  assert.match(u, /name="price"/); assert.match(u, /name="courier"/);
  assert.doesNotMatch(u, /type="month"/);
});

test('PRD-16 AC4: a purchase above the agreed cost raises "Price above agreed cost" (database test)', () => {
  const m = read('supabase/migrations/20261212000044_costs_boxes_clear.sql');
  assert.match(m, /set_flag\('price_above_agreed', 'critical'/);
  assert.match(read('lib/format.ts'), /price_above_agreed: 'Price above agreed cost'/);
});

// ---------------------------------------------------------------- PRD-17: other SKUs
test('PRD-17 AC1: other platforms\' SKUs (eBay, Etsy, Shopify…) are optional when creating a product and show on the product\'s page', () => {
  assert.deepEqual(cleanSkus([{ platform: 'eBay', sku: ' EB-1 ' }, { platform: 'Etsy', sku: '' }, { platform: 'ebay', sku: 'EB-2' }, { platform: 'Shopify', sku: 'SH-1' }]),
    [{ platform: 'eBay', sku: 'EB-1' }, { platform: 'Shopify', sku: 'SH-1' }]);
  assert.match(read('components/NewProductFields.tsx'), /\+ Add a SKU \(eBay, Etsy, Shopify…\)/);
  assert.match(read('app/(app)/products/actions.ts'), /from\('product_skus'\)\.insert/);
  // changed by PRD-20 (15 Dec 2026): the catalogue's Listings column was removed, so other SKUs show on the product's page (PRD-19)
  assert.match(read('app/(app)/products/[id]/page.tsx'), /product_skus\(id, platform, sku\)/);
});

// ---------------------------------------------------------------- MRG-24 / MRG-25
test('MRG-24 AC1: each priced platform shows the price, the profit per unit in £ (red if a loss) and the ROI', () => {
  const p = read('app/(app)/margins/page.tsx');
  assert.match(p, /gbp\(Math\.abs\(x\.result!\.profit\)\)\} profit/);
  assert.match(p, /x\.result!\.profit < 0 \? 'text-red-600/);
});

// Changed by MRG-26 (11 Dec 2026): a product not in the catalogue is no longer created here; it goes to Check a margin first.
test('MRG-25 AC1: New margin line: the product is chosen as you type; the line opens once chosen', () => {
  const n = read('app/(app)/margins/new/page.tsx');
  assert.match(n, /<PickProduct company=\{companyCode\} \/>/);
  assert.doesNotMatch(n, /Find a product/);
  assert.match(n, /\{product && <ProductForm/);
  assert.match(n, /product\?\.agreed_unit_price \?\? last\?\.unit_price/);
  assert.match(read('app/(app)/margins/new/PickProduct.tsx'), /<ProductPicker value=\{null\} company=\{company\} checkHref=/);
});

// ---------------------------------------------------------------- SHP-10 / SHP-11 / SHP-12
test('SHP-10 AC1: a box name is used once a month across all companies; New purchase suggests the month\'s next number', () => {
  const boxes = [{ period_month: '2026-12-01', box_no: '1' }, { period_month: '2026-12-01', box_no: '2' }, { period_month: '2027-01-01', box_no: '1' }];
  assert.deepEqual(boxNosByMonth(boxes), { '2026-12-01': '3', '2027-01-01': '2' });
  assert.equal(boxNameTaken(' 2 ', '2026-12-01', boxes), true);
  assert.equal(boxNameTaken('2', '2027-01-01', boxes), false);
  assert.match(read('supabase/migrations/20261212000044_costs_boxes_clear.sql'), /Each box needs its own name in a month/);
});

test('SHP-11 AC1: a box can be marked Closed; SHP-12 AC1: Shipments opens on All, with every status to choose', () => {
  assert.match(read('app/(app)/shipments/[id]/ReceiveForm.tsx'), /<option value="closed">Closed<\/option>/);
  assert.match(read('app/(app)/shipments/actions.ts'), /'cancelled', 'closed'\]/);
  const p = read('app/(app)/shipments/page.tsx');
  assert.match(p, /closed: 'Closed'/);
  assert.match(p, /const status = sp\.status \?\? 'all';/);
  assert.match(p, /\['all', 'in_transit', 'received_partial', 'received', 'closed', 'lost', 'cancelled'\]/);
});

// ---------------------------------------------------------------- PAY-08
test('PAY-08 AC1: a part-paid box shows the amount paid in green and what is left in red, everywhere it is shown', () => {
  assert.equal(payTone('paid', 5000), PAID_TONE);
  assert.equal(payTone('left', 5000), LEFT_TONE);
  assert.equal(payTone('paid', 0), '');
  assert.equal(payTone('left', 0), PAID_TONE);
  assert.match(LEFT_TONE, /text-red-600/); assert.match(PAID_TONE, /text-emerald-700/);
  for (const f of ['app/(app)/shipments/[id]/page.tsx', 'app/(app)/reconciliation/pay/PayForm.tsx', 'app/(app)/reconciliation/page.tsx', 'app/(app)/purchases/page.tsx']) {
    assert.match(read(f), /payTone\('paid'/, f); assert.match(read(f), /payTone\('left'/, f);
  }
});

// ---------------------------------------------------------------- PUR-10
test('PUR-10 AC1: the update file keeps backup copies, then clears purchases, boxes and payments (database test)', () => {
  const u = read('supabase/updates/2026-12-12b_costs_boxes_clear.sql');
  for (const t of ['purchase_lines', 'shipments', 'payments', 'credit_notes']) assert.ok(u.indexOf(`${t}_backup_20261212`) < u.indexOf('select clear_purchase_history();'), t);
});

// ---------------------------------------------------------------- FLG-06
test('FLG-06 AC1: Issues opens on my own to-dos; "Unassigned" replaces "Everyone"', () => {
  assert.equal(parseCaseFilters({ person: 'me' }).person, 'me');
  assert.equal(parseCaseFilters({ person: 'unassigned' }).person, 'unassigned');
  assert.equal(parseCaseFilters({ person: 'everyone' }).person, null);
  const t = read('app/(app)/issues/TodoView.tsx');
  assert.match(t, /const person = f\.person \?\? 'me';/);
  assert.match(t, /<option value="unassigned">Unassigned<\/option>/);
  assert.doesNotMatch(t, />Everyone</);
  assert.doesNotMatch(read('app/(app)/cases/forms.tsx'), /Everyone \(every admin/);
});

test('FLG-06 AC2: status is Open, In progress or Resolved (no "Open or in progress"); Open first', () => {
  assert.equal(parseCaseFilters({ status: 'not_resolved' }).status, null);
  const t = read('app/(app)/issues/TodoView.tsx');
  assert.match(t, /const status = f\.status \?\? 'open';/);
  assert.doesNotMatch(t, /Open or in progress/);
});

test('12 Dec batch: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PRD-15', 'PRD-16', 'PRD-17', 'MRG-24', 'MRG-25', 'SHP-10', 'SHP-11', 'SHP-12', 'PAY-08', 'PUR-10', 'FLG-06']) {
    assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id);
  }
});
