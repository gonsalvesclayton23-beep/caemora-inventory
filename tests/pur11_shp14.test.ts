import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupByShipment, type GroupLine, type GroupShipment } from '../lib/purchase-groups.ts';

const read = (p: string) => readFileSync(p, 'utf8');
const ship = (id: number): GroupShipment => ({ id, box_no: String(id), amazon_shipment_id: null, tracking_no: null, company_code: 'CMR', company_name: 'Caemora Ltd',
  status: 'in_transit', destination: 'home', created_on: '2026-12-01' });
const line = (id: number, vendor: string | null, shipment_id: number | null): GroupLine => ({ id, period_month: '2026-12-01', product_name: `P${id}`, qty: 10,
  currency: 'INR', line_total: 100, received_qty: 0, shipment_id, vendor_id: vendor ? vendor.length : null, vendor_name: vendor });

// ---------------------------------------------------------------- PUR-11: the supplier on each box on Purchases
test('PUR-11 AC1: each box on Purchases names the supplier(s) its products were bought from', () => {
  const g = groupByShipment([line(1, 'Peace Enterprises', 3), line(2, 'Peace Enterprises', 3), line(3, 'Folkbella', 1), line(4, 'Peace Enterprises', 1), line(5, null, null)],
    [], [ship(1), ship(3)]);
  const by = (t: string) => g.find((x) => x.title === t)!;
  assert.deepEqual(by('Box 3').suppliers, ['Peace Enterprises']);
  assert.deepEqual(by('Box 1').suppliers, ['Folkbella', 'Peace Enterprises'], 'a box with two suppliers lists both');
  assert.deepEqual(by('Not in a shipment yet').suppliers, [], 'no supplier on the line: nothing listed');
  const p = read('app/(app)/purchases/page.tsx');
  assert.match(p, /Supplier\{g\.suppliers\.length > 1 \? 's' : ''\}: <b[^>]*>\{g\.suppliers\.join\(', '\)\}<\/b>/);
});

// ---------------------------------------------------------------- SHP-14: supplier details on the box
test('SHP-14 AC1: the box page shows a Supplier card with each supplier\'s details and a link to its page', () => {
  const p = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(p, /from\('purchase_lines'\)\.select\('id, remarks, vendor_id'\)/);
  assert.match(p, /from\('vendors'\)\.select\('id, code, name, kind, contact_name, phone, email, city, country, lead_time_days, payment_terms'\)/);
  assert.match(p, /<h2 className="mb-2 font-medium">Supplier\{suppliers\.length > 1 \? 's' : ''\}<\/h2>/);
  assert.match(p, /href=\{`\/suppliers\/\$\{v\.id\}`\}/);
  assert.match(p, /href=\{`tel:\$\{v\.phone\}`\}/);
  assert.match(p, /href=\{`mailto:\$\{v\.email\}`\}/);
});

test('PUR-11 / SHP-14: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PUR-11', 'SHP-14']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(r, new RegExp(`### ${id}`)); assert.match(g, new RegExp(id)); }
});
