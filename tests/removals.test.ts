// RET-06 / RET-07 (4 Dec 2026): Amazon removal orders are not customer returns (researched): an order covers several products,
// arrives in several parcels (or never: disposal, liquidation); two chase checks; Amazon's claim window. Customer returns record
// how the buyer was refunded. Clayton's "go": changes 1–5, 7, 8 (not the removal fee); orders entered in the app and imported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REMOVAL_TYPES, REMOVAL_STATUSES, outstanding, validateRemovalLine, REFUND_TYPES, platformClaim } from '../lib/returns.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('RET-06 AC1: a removal order (Return, Disposal, Liquidation) with products and parcels', () => {
  assert.deepEqual(REMOVAL_TYPES.map((t) => t.label), ['Return to address', 'Disposal', 'Liquidation']);
  assert.deepEqual(REMOVAL_STATUSES.map((t) => t.label), ['In process', 'Completed', 'Cancelled']);
  const page = read('app/(app)/returns/removals/[id]/page.tsx');
  assert.match(page, /v_removal_lines/);
  assert.match(page, /<ShipmentForm/, 'add a parcel');
  assert.match(read('app/(app)/returns/removals/actions.ts'), /add_removal_shipment/);
  assert.match(read('app/(app)/returns/page.tsx'), /v_removal_orders/, 'the Amazon removals tab lists orders');
});

test('RET-06 AC3: what is left to ship; cancelled and disposed can\'t be more than requested', () => {
  assert.equal(outstanding({ requested_qty: 4, cancelled_qty: 1, disposed_qty: 0, shipped_qty: 3 }), 0);
  assert.equal(outstanding({ requested_qty: 5, cancelled_qty: 0, disposed_qty: 0, shipped_qty: 0 }), 5);
  assert.equal(validateRemovalLine({ requested: '4', cancelled: '1', disposed: '' }), null);
  assert.equal(validateRemovalLine({ requested: '4', cancelled: '3', disposed: '2' }), "Cancelled and disposed can't be more than requested (4)");
  assert.equal(validateRemovalLine({ requested: '0', cancelled: '', disposed: '' }), 'Enter the requested quantity, 1 or more');
});

test('RET-06 AC4/AC5: the two checks and the claim window are settings', () => {
  const s = read('app/(app)/returns/settings/page.tsx');
  for (const k of ['removal_in_process_days', 'amazon_claim_days']) assert.match(s, new RegExp(k));
});

test('RET-07 AC1: how the buyer was refunded, the date and the return postage', () => {
  assert.deepEqual(REFUND_TYPES.map((t) => t.key), ['after_inspection', 'first_scan', 'returnless']);
  const f = read('app/(app)/returns/forms.tsx');
  for (const n of ['refund_type', 'refund_on', 'return_postage_gbp']) assert.match(f, new RegExp(`name="${n}"`));
});

test('RET-07 AC2: the claim is named for the platform', () => {
  assert.equal(platformClaim('AMAZON_FBM'), 'SAFE-T claim');
  assert.equal(platformClaim('EBAY'), 'eBay case');
  assert.equal(platformClaim('SHOPIFY'), 'Platform case');
});
