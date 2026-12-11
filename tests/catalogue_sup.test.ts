import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { dispatchMayOpen } from '../lib/dispatch.ts';
import { DOC_TYPES, docTypeLabel, kindLabel, purchaseVendors, SUPPLIER_KINDS, validateSupplier, type SupplierInput } from '../lib/suppliers.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const base: SupplierInput = { name: 'Sun Pharma Works', kind: 'manufacturer', country: 'IN', default_currency: 'INR', aliases: '', notes: '' };

// ---------------------------------------------------------------- SUP-13 AC1: a Suppliers tab, a catalogue like Products
// UI-06 (11 Dec 2026): Products catalogue moved up to third; Suppliers stayed where it was, so it is no longer right after it.
test('SUP-13 AC1: Suppliers is in the menu for everyone (not for Dispatch logins)', () => {
  const i = NAV.findIndex((n) => n.href === '/suppliers');
  assert.deepEqual(NAV[i], { href: '/suppliers', label: 'Suppliers', who: 'all' });
  assert.equal(dispatchMayOpen('/suppliers'), false);
});

test('SUP-13 AC1: supplier types include manufacturer, supplier and courier', () => {
  const keys = SUPPLIER_KINDS.map((k) => k.key);
  for (const k of ['manufacturer', 'supplier', 'courier', 'india_partner', 'alibaba', 'other']) assert.ok(keys.includes(k as never), k);
  assert.equal(kindLabel('courier'), 'Courier');
  assert.equal(kindLabel('manufacturer'), 'Manufacturer');
});

test('SUP-13 AC1: the list shows the supplier ID, type and what they specialise in, with search and a type filter; each opens its own page', () => {
  const page = read('app/(app)/suppliers/page.tsx');
  for (const s of [/code/, /specialities/, /lead_time_days/, /name="q"/, /name="kind"/, /href=\{`\/suppliers\/\$\{v\.id\}`\}/]) assert.match(page, s);
  assert.ok(existsSync('app/(app)/suppliers/[id]/page.tsx'));
});

// ---------------------------------------------------------------- SUP-13 AC2: details
test('SUP-13 AC2: address, contacts, tax numbers, specialities, lead time, terms and courier are saved and checked', () => {
  const r = validateSupplier({ ...base, contact_name: ' Mr Shah ', phone: '+91 98200 00000', email: 'Sales@SunPharma.example', website: 'sunpharma.example',
    address: '12 MIDC Road', city: 'Mumbai', postcode: '400093', tax_no: '27AAAAA0000A1Z5', company_no: '', specialities: 'Antacids, oral care',
    lead_time_days: '21', payment_terms: '50% advance', min_order: '500 units', courier_vendor_id: '7' });
  assert.ok('row' in r);
  assert.equal(r.row.contact_name, 'Mr Shah');
  assert.equal(r.row.email, 'sales@sunpharma.example');
  assert.equal(r.row.lead_time_days, 21);
  assert.equal(r.row.company_no, null);
  assert.equal(r.row.courier_vendor_id, 7);
  assert.equal(r.row.specialities, 'Antacids, oral care');
  for (const bad of ['-1', '400', '2.5', 'soon']) assert.match((validateSupplier({ ...base, lead_time_days: bad }) as { error: string }).error, /lead time/i, bad);
  assert.match((validateSupplier({ ...base, email: 'not an email' }) as { error: string }).error, /email/i);
  const blank = validateSupplier(base);
  assert.ok('row' in blank && blank.row.lead_time_days === null && blank.row.email === null);
});

test('SUP-13 AC2: the add and edit forms carry every detail', () => {
  const forms = read('app/(app)/suppliers/forms.tsx');
  for (const f of ['contact_name', 'phone', 'email', 'website', 'address', 'city', 'postcode', 'tax_no', 'company_no', 'specialities', 'lead_time_days', 'payment_terms', 'min_order', 'courier_vendor_id'])
    assert.match(forms, new RegExp(f), f);
});

// ---------------------------------------------------------------- SUP-13 AC3: paperwork
test('SUP-13 AC3: paperwork is uploaded with a type and an optional expiry, and opened through a private link', () => {
  assert.deepEqual(DOC_TYPES.map((d) => d.key), ['contract', 'rate_card', 'price_list', 'certificate', 'tax', 'bank', 'other']);
  assert.equal(docTypeLabel('rate_card'), 'Rate card');
  const form = read('app/(app)/suppliers/[id]/DocumentForm.tsx');
  assert.match(form, /type="file"/);
  assert.match(form, /valid_until|validUntil/);
  assert.match(form, /disabled=\{[^}]*pending/);
  assert.match(read('lib/invoiceUpload.ts'), /suppliers\//);
  assert.match(read('app/(app)/suppliers/file/[id]/route.ts'), /createSignedUrl/);
  const page = read('app/(app)/suppliers/[id]/page.tsx');
  assert.match(page, /v_supplier_documents/);
  assert.match(page, /expired/i);
});

// ---------------------------------------------------------------- SUP-13 AC4: the supplier's page
test('SUP-13 AC4: the supplier page shows what we buy from them (last price, courier, date) and, for a courier, who uses it', () => {
  const page = read('app/(app)/suppliers/[id]/page.tsx');
  assert.match(page, /v_supplier_products/);
  assert.match(page, /last_price/);
  assert.match(page, /last_courier/);
  assert.match(page, /courier_vendor_id/);
});

// ---------------------------------------------------------------- SUP-13 AC5: linked to New purchase
test('SUP-13 AC5: "New purchase" from a supplier\'s page chooses that supplier; couriers are not offered as the seller', () => {
  assert.match(read('app/(app)/suppliers/[id]/page.tsx'), /\/purchases\/new\?vendor=\$\{/);
  const vendors = [{ id: 1, name: 'Peace Enterprises', kind: 'india_partner' }, { id: 2, name: 'Krystal Couriers', kind: 'courier' }, { id: 3, name: 'Sun Pharma Works', kind: 'manufacturer' }];
  assert.deepEqual(purchaseVendors(vendors).map((v) => v.id), [1, 3]);
  const newPage = read('app/(app)/purchases/new/page.tsx');
  assert.match(newPage, /vendor\?: string/);
  assert.match(newPage, /purchaseVendors\(/);
  assert.match(read('app/(app)/purchases/new/PurchaseForm.tsx'), /initialVendorId/);
});

test('SUP-13: guide and requirements describe the catalogue', () => {
  assert.match(read('docs/requirements.md'), /\| SUP-13 \|/);
  assert.match(read('docs/how-it-works.md'), /SUP-13/);
});
