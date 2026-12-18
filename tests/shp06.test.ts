// SHP-06 (18 Dec 2026): FBA box status and units received from Amazon Seller Central, Caemora (CMR) first.
// The database side of each AC is in supabase/tests/amazon_inbound.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AMAZON_COMPANIES, REFRESH_MINUTES, amazonBoxView, amazonError, amazonLabel, connectedCompanies, dueForAmazon, isConnected,
  parseItems, parseShipments, tokenEnvName,
} from '../lib/amazon';

const read = (p: string) => readFileSync(p, 'utf8');
const ENV = { SPAPI_CLIENT_ID: 'amzn1.application-oa2-client.x', SPAPI_CLIENT_SECRET: 's', SPAPI_REFRESH_TOKEN_CMR: 'Atzr|x' };
const now = new Date('2026-12-18T12:00:00Z');

test('SHP-06 AC1: Amazon\'s Receiving shows as "Receiving (Amazon)" with when it was last updated', () => {
  assert.equal(amazonLabel('RECEIVING'), 'Receiving (Amazon)');
  const v = amazonBoxView({ company_code: 'CMR', amazon_shipment_id: 'FBA15MRYZWHR' },
    { amazon_status: 'RECEIVING', checked_at: '2026-12-18T11:30:00Z', units_shipped: 45, units_received: 12 }, ENV)!;
  assert.equal(v.manual, false);
  if (!v.manual) { assert.equal(v.label, 'Receiving (Amazon)'); assert.equal(v.checked_at, '2026-12-18T11:30:00Z'); assert.equal(v.units, '12 of 45 received'); }
  assert.match(read('components/AmazonStatus.tsx'), /Last updated from Amazon/);
});

test('SHP-06 AC1: a box is asked about again once it is an hour old, while someone looks, and by the daily job', () => {
  assert.equal(REFRESH_MINUTES, 60);
  const box = { status: 'in_transit', company_code: 'CMR', amazon_shipment_id: 'FBA15MRYZWHR', created_on: '2026-12-01', amazon_status: 'RECEIVING', checked_at: '2026-12-18T11:30:00Z' };
  assert.equal(dueForAmazon(box, now, ENV), false);
  assert.equal(dueForAmazon({ ...box, checked_at: '2026-12-18T10:59:00Z' }, now, ENV), true);
  assert.equal(dueForAmazon({ ...box, checked_at: null, amazon_status: null }, now, ENV), true);
  assert.equal(dueForAmazon({ ...box, amazon_status: 'CLOSED', status: 'received', checked_at: null }, now, ENV), false, 'closed boxes are done');
  for (const p of ['app/(app)/shipments/page.tsx', 'app/(app)/shipments/[id]/page.tsx']) assert.match(read(p), /syncAmazon\(adminClient\(\), 'due'\)/);
  assert.match(read('app/api/cron/tracking/route.ts'), /syncAmazon\(admin, 'due'\)/);
  assert.match(read('app/(app)/shipments/actions.ts'), /export async function refreshAmazon/);
});

test('SHP-06 AC2: Amazon\'s items give units shipped and received per SKU; a receipt filled from Amazon says so', () => {
  const items = parseItems({ payload: { ItemData: [
    { SellerSKU: 'CMR-SOAP', FulfillmentNetworkSKU: 'X00SOAP001', QuantityShipped: 30, QuantityReceived: 28 },
    { SellerSKU: 'CMR-CREAM', FulfillmentNetworkSKU: 'X00CREAM01', QuantityShipped: 15, QuantityReceived: 15 },
  ] } });
  assert.deepEqual(items.map((i) => [i.sku, i.shipped, i.received]), [['CMR-SOAP', 30, 28], ['CMR-CREAM', 15, 15]]);
  assert.deepEqual(parseShipments({ payload: { ShipmentData: [{ ShipmentId: 'fba15mryzwhr', ShipmentStatus: 'CLOSED', DestinationFulfillmentCenterId: 'LTN4' }] } }),
    [{ id: 'FBA15MRYZWHR', status: 'CLOSED', fc: 'LTN4' }]);
  const v = amazonBoxView({ company_code: 'CMR', amazon_shipment_id: 'FBA15MRYZWHR' },
    { amazon_status: 'CLOSED', checked_at: '2026-12-18T11:30:00Z', units_shipped: 45, units_received: 43, received_by_amazon: true }, ENV)!;
  assert.ok(!v.manual && v.fromAmazon);
  assert.match(read('components/AmazonStatus.tsx'), /Received from Amazon/);
});

test('SHP-06 AC3: the warning is named "Units sent don\'t match Amazon"', () => {
  assert.match(read('lib/format.ts'), /amazon_units_mismatch: "Units sent don't match Amazon"/);
  assert.match(read('supabase/migrations/20261224000060_amazon_inbound.sql'), /'amazon_units_mismatch', 'warning'/);
});

test('SHP-06 AC4: when Amazon refuses, the reason is plain, an info flag follows after 24 hours, and the box can be received by hand', () => {
  assert.match(amazonError('CMR', 400, '{"error":"invalid_grant"}'), /authorise CIMS again and replace SPAPI_REFRESH_TOKEN_CMR in Vercel/);
  assert.match(amazonError('CMR', 401, '{"error":"invalid_client"}'), /SPAPI_CLIENT_ID and SPAPI_CLIENT_SECRET/);
  assert.match(read('supabase/migrations/20261224000060_amazon_inbound.sql'), /'amazon_unreachable', 'info'[\s\S]*interval '24 hours'/);
  assert.match(read('components/AmazonStatus.tsx'), /You can still receive the box by hand/);
});

test('SHP-06 AC5: each company has its own Seller Central key; only Caemora is connected for now, the others are Manual', () => {
  assert.deepEqual([...AMAZON_COMPANIES], ['CMR', 'ARC', 'GOE']);
  assert.equal(tokenEnvName('arc'), 'SPAPI_REFRESH_TOKEN_ARC');
  assert.deepEqual(connectedCompanies(ENV), ['CMR']);
  assert.equal(isConnected('ARC', ENV), false);
  assert.equal(isConnected('CMR', { SPAPI_REFRESH_TOKEN_CMR: 'x' }), false, 'needs the app keys too');
  const v = amazonBoxView({ company_code: 'ARC', amazon_shipment_id: 'FBA15ARC' }, null, ENV)!;
  assert.equal(v.manual, true); assert.equal(v.label, 'Manual');
  assert.equal(dueForAmazon({ status: 'in_transit', company_code: 'ARC', amazon_shipment_id: 'FBA15ARC', created_on: null, amazon_status: null, checked_at: null }, now, ENV), false);
  assert.equal(amazonBoxView({ company_code: 'CMR', amazon_shipment_id: null }, null, ENV), null, 'no FBA ID: nothing to show');
});

test('SHP-06: the keys stay on the server (never NEXT_PUBLIC_, never in the browser code)', () => {
  const sync = read('lib/amazon-sync.ts');
  assert.match(sync, /process\.env\[tokenEnvName\(code\)\]/);
  assert.doesNotMatch(read('components/AmazonStatus.tsx'), /process\.env/);
  assert.doesNotMatch(sync + read('lib/amazon.ts'), /NEXT_PUBLIC_SPAPI/);
});

test('SHP-06 (18 Dec 2026, after first use): Amazon\'s own words are shown when it refuses, and background checks wait their turn', async () => {
  const { amazonSays, shouldTry, RETRY_AFTER_MINUTES, RETRY_AFTER_FAILURE_MINUTES } = await import('../lib/amazon');
  const body = '{"errors":[{"code":"QuotaExceeded","message":"You exceeded your quota for the requested resource."}]}';
  assert.equal(amazonSays(body), 'QuotaExceeded: You exceeded your quota for the requested resource.');
  assert.match(amazonError('CMR', 429, body), /slow down \(too many requests: QuotaExceeded/);
  assert.match(amazonError('CMR', 400, '{"errors":[{"code":"InvalidInput","message":"Invalid ShipmentId"}]}'), /Amazon answered 400: InvalidInput: Invalid ShipmentId\./);
  assert.equal(RETRY_AFTER_MINUTES, 2); assert.equal(RETRY_AFTER_FAILURE_MINUTES, 10);
  const t = (mins: number) => new Date(now.getTime() - mins * 60_000).toISOString();
  assert.equal(shouldTry(null, now), true);
  assert.equal(shouldTry({ last_tried_at: t(1), last_error: null }, now), false, 'another page just asked');
  assert.equal(shouldTry({ last_tried_at: t(3), last_error: null }, now), true);
  assert.equal(shouldTry({ last_tried_at: t(5), last_error: 'busy' }, now), false, 'Amazon just refused');
  assert.equal(shouldTry({ last_tried_at: t(5), last_error: 'busy' }, now, true), true, 'Check Amazon now always asks');
  const sync = read('lib/amazon-sync.ts');
  assert.match(sync, /which === 'due' && !shouldTry/);
  assert.match(sync, /retry-after/);
  assert.match(sync, /tokens\.set\(code, \{ token, until: Date\.now\(\) \+ 50 \* 60_000 \}\)/);
});
