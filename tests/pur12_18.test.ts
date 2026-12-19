import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxDestination, catalogueCost, FBM_ADDRESSES, listingCodes } from '../lib/purchaseEntry.ts';
import { validateWeight } from '../lib/supplier.ts';
import { groupByShipment } from '../lib/purchase-groups.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const form = () => read('app/(app)/purchases/new/PurchaseForm.tsx');
const actions = () => read('app/(app)/purchases/actions.ts');
const list = () => read('app/(app)/purchases/page.tsx');

// ---------------------------------------------------------------- PUR-12: Purchases shows ASIN, FNSKU, SKU and supplier
test('PUR-12 AC1: each product on Purchases shows its FNSKU, ASIN and SKU (missing ones highlighted) and its supplier', () => {
  assert.deepEqual(listingCodes({ fnsku: 'X002GU0HQR', asin: null, sku: 'CEL-1' }), { fnsku: 'X002GU0HQR', asin: null, sku: 'CEL-1', missing: ['ASIN'] });
  assert.deepEqual(listingCodes(null).missing, ['FNSKU', 'ASIN', 'SKU']);
  const p = list();
  assert.match(p, /<th>FNSKU<\/th><th>ASIN<\/th><th>SKU<\/th>/);
  assert.match(p, /<th>Supplier<\/th>/);
  assert.match(p, /<Codes /);
  assert.match(p, /from\('listings'\)\.select\('id, sku'\)/);
  assert.match(read('lib/queries.ts'), /listing_id, asin/);
});

test('PUR-12 AC2: the supplier can be changed after the purchase is saved (each line, or a whole box at once)', () => {
  assert.match(actions(), /export async function changeBoxSupplier/);
  assert.match(list(), /<ChangeSupplier /);
  assert.match(read('app/(app)/purchases/[id]/EditLineForm.tsx'), /name="vendor_id"/);
});

// ---------------------------------------------------------------- PUR-13: destination FBA or FBM
test('PUR-13 AC1: a new box goes to FBA (Amazon shipment ID required) or FBM (Home – Collingtree, Northampton)', () => {
  assert.deepEqual(boxDestination({ destination: 'FBA', amazonShipmentId: ' fba15abc123 ' }), { destination: 'amazon', channel: 'FBA', amazonShipmentId: 'FBA15ABC123' });
  assert.deepEqual(boxDestination({ destination: 'FBA', amazonShipmentId: '' }), { error: 'An FBA box goes to an Amazon warehouse: enter its Amazon shipment ID (FBA…).' });
  assert.deepEqual(boxDestination({ destination: 'FBM', amazonShipmentId: 'FBA1' }), { destination: 'home', channel: 'FBM', amazonShipmentId: null });
  assert.deepEqual(boxDestination({ destination: '', amazonShipmentId: '' }), { error: 'Choose the destination: FBA (Amazon warehouse) or FBM (home).' });
  assert.deepEqual([...FBM_ADDRESSES], ['Home – Collingtree, Northampton']);
  const f = form();
  assert.match(f, /Destination \*/);
  assert.match(f, /Amazon shipment ID \*/);
  assert.match(f, /FBM_ADDRESSES\.map/);
  assert.match(actions(), /boxDestination\(/);
});

// ---------------------------------------------------------------- PUR-14: date sent and weight optional
test('PUR-14 AC1: date sent and box weight are optional when a box is made (a weight that is given is still checked)', () => {
  assert.deepEqual(validateWeight('', { optional: true }), { kg: null });
  assert.deepEqual(validateWeight('22.456', { optional: true }), { kg: 22.46 });
  assert.ok('error' in validateWeight('101', { optional: true }));
  const f = form();
  assert.match(f, /Date sent \(optional\)/);
  assert.match(f, /Box weight \(kg, optional\)/);
  assert.doesNotMatch(actions(), /Enter the date the box was sent/);
  assert.match(actions(), /validateWeight\(s\.weightKg, \{ optional: true \}\)/);
});

// ---------------------------------------------------------------- PUR-15: tracking optional, flagged
test('PUR-15 AC1: the tracking number is optional; without one the box is flagged as a to-do', () => {
  const f = form();
  assert.match(f, /Tracking no\. \(optional\)/);
  assert.match(f, /No tracking number: this box will be flagged as a to-do until it is added\./);
  assert.match(read('lib/format.ts'), /missing_tracking: 'No tracking number'/);
  assert.match(read('supabase/updates/2026-12-16_variants_tracking.sql'), /set_flag\('missing_tracking'/);
});

// ---------------------------------------------------------------- PUR-16: products only from the catalogue, cost locked
test('PUR-16 AC1: New purchase no longer creates products; they are added in the Products catalogue first', () => {
  const f = form();
  assert.doesNotMatch(f, /createProduct\(/);
  assert.doesNotMatch(f, /as a new catalogue product/);
  assert.match(f, /add it in the Products catalogue first/);
});

test('PUR-16 AC2: price and courier per unit come from the catalogue and are locked (on the form, when saved and when a line is edited)', () => {
  const p = { agreed_unit_price: 80, agreed_price_currency: 'INR', agreed_courier_per_unit: 55, agreed_courier_currency: 'INR' };
  assert.deepEqual(catalogueCost(p, 'INR'), { unitPrice: 80, courierPerUnit: 55 });
  assert.deepEqual(catalogueCost({ ...p, agreed_unit_price: null }, 'INR'), { error: 'No agreed cost in the Products catalogue: add it there first.' });
  assert.deepEqual(catalogueCost({ ...p, agreed_price_currency: 'USD', agreed_courier_currency: 'USD' }, 'INR'),
    { error: 'Its agreed cost is in $ USD but this purchase is in ₹ INR: change the purchase currency, or its cost in the Products catalogue.' });
  // Changed 19 Dec 2026 by PUR-22: on New purchase the catalogue's figures are filled in and can be typed over; a figure that
  // isn't the catalogue's needs a reason and is flagged (tests/pur21_25.test.ts). A saved line stays locked (below, and PUR-19).
  assert.match(form(), /catalogueCost\(p, currency\)/);  // filled in from the catalogue
  assert.match(actions(), /offCatalogue\(/);            // the server compares what was typed with the catalogue
  assert.doesNotMatch(actions().slice(actions().indexOf('const LINE_FIELDS')), /'unit_price', 'courier_per_unit', 'currency'/);
  assert.match(read('app/(app)/purchases/[id]/EditLineForm.tsx'), /LOCKED = \['unit_price', 'courier_per_unit', 'currency'\]/);
});

// ---------------------------------------------------------------- PUR-17: more products in the box; codes shown
test('PUR-17 AC1: "+ Add another product" adds more catalogue products to the same box; each shows its FNSKU, ASIN and SKU, missing ones highlighted', () => {
  const f = form();
  assert.match(f, /\+ Add another product to this box/);
  assert.match(f, /listingCodes\(/);
  assert.match(f, /No \{c\}/);
  assert.match(read('app/(app)/purchases/actions.ts'), /listings\(id, company_code, channel, fnsku, asin, sku\)/);
});

// ---------------------------------------------------------------- PUR-18: stay on Purchases, latest on top
test('PUR-18 AC1: saving stays on Purchases with the new purchase at the top', () => {
  assert.match(actions(), /redirect\(`\/purchases\?month=\$\{input\.month\}&saved=\$\{input\.lines\.length\}`\)/);
  assert.doesNotMatch(actions(), /redirect\(`\/shipments\/\$\{shipmentId\}\?saved=/);
  const ship = (id: number, created_on: string) => ({ id, box_no: String(id), amazon_shipment_id: null, tracking_no: null, company_code: 'CMR', company_name: 'CMR', status: 'in_transit', destination: 'home', created_on });
  const line = (id: number, shipment_id: number) => ({ id, period_month: '2026-12-01', product_name: `P${id}`, qty: 1, currency: 'INR', line_total: 10, received_qty: 0, shipment_id });
  // box 1 was sent later but box 2 was entered last: box 2 is on top
  const g = groupByShipment([line(5, 1), line(9, 2)], [], [ship(1, '2026-12-10'), ship(2, '2026-12-01')]);
  assert.deepEqual(g.map((x) => x.shipment?.id), [2, 1]);
});

test('PUR-12..18: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PUR-12', 'PUR-13', 'PUR-14', 'PUR-15', 'PUR-16', 'PUR-17', 'PUR-18', 'PAY-09']) {
    assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id);
  }
});
