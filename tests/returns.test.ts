// RET-01..RET-05 (4 Dec 2026): Returns (customer returns and Amazon removals). Clayton's answers: one register with losses
// ("Refunds & losses"); GS = Goasales, OB = Caemora Ltd; "To send to FBA" list with a Sent button; every role can open Returns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { dispatchMayOpen } from '../lib/dispatch.ts';
import { cleanTracking, trackingUrl, receivedText, validateParts, parseReturnFilters, reasonsReport, RETURN_STATUSES } from '../lib/returns.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('RET-01 AC3: a Returns tab for every role, with Customer returns and Amazon removals', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/returns'), { href: '/returns', label: 'Returns', who: 'all' });
  assert.equal(dispatchMayOpen('/returns'), true, 'Dispatch logins can open it too');
  const page = read('app/(app)/returns/page.tsx');
  assert.match(page, /Customer returns/);
  assert.match(page, /Amazon removals/);
});

test('RET-01 AC3: filters by company, platform, status and month; search by product, tracking number or removal ID', () => {
  assert.deepEqual(RETURN_STATUSES.map((s) => s.label), ['In transit', 'Received', 'Actioned', 'Not received']);
  assert.deepEqual(parseReturnFilters({ tab: 'removals', company: 'CMR', platform: 'EBAY', status: 'received', month: '2026-11', q: ' 261112U1E ' }),
    { kind: 'removal', company: 'CMR', platform: 'EBAY', status: 'received', month: '2026-11-01', q: '261112U1E' });
  assert.deepEqual(parseReturnFilters({}), { kind: 'customer', company: null, platform: null, status: null, month: null, q: null });
  assert.deepEqual(parseReturnFilters({ status: 'nonsense', month: 'x' }), { kind: 'customer', company: null, platform: null, status: null, month: null, q: null });
  const q = read('app/(app)/returns/page.tsx');
  assert.match(q, /product_name\.ilike|tracking_no\.ilike|removal_order_id\.ilike/);
});

test('RET-01 AC4: a Track link for Royal Mail, Evri and DPD', () => {
  assert.equal(trackingUrl('royal_mail', 'QD366867338GB'), 'https://www.royalmail.com/track-your-item#/tracking-results/QD366867338GB');
  assert.equal(trackingUrl('evri', 'H01ABC'), 'https://www.evri.com/track/parcel/H01ABC');
  assert.equal(trackingUrl('dpd', '1550 1234'), 'https://track.dpd.co.uk/parcels/15501234');
  assert.equal(trackingUrl('other', 'X1'), null);
  assert.equal(trackingUrl('royal_mail', ''), null);
  // the sheets write the carrier in brackets after the number
  assert.deepEqual(cleanTracking('QD366867338GB(ROYAL_TRACKED)'), { number: 'QD366867338GB', carrier: 'royal_mail' });
  assert.deepEqual(cleanTracking('1Z44VW576841891772(UPS_SMALL)'), { number: '1Z44VW576841891772', carrier: 'ups' });
  assert.deepEqual(cleanTracking('T0029A0245413167(HERMES_UK_PARCEL_48)'), { number: 'T0029A0245413167', carrier: 'evri' });
  assert.deepEqual(cleanTracking(' VX628237048GB '), { number: 'VX628237048GB', carrier: null });
});

test('RET-02 AC2/AC4: "Received: 1 of 2, 1 short"; parts must add up', () => {
  assert.equal(receivedText({ received_qty: 1, expected_qty: 2 }), 'Received: 1 of 2, 1 short');
  assert.equal(receivedText({ received_qty: 2, expected_qty: 2 }), 'Received: 2 of 2');
  assert.equal(receivedText({ received_qty: null, expected_qty: 2 }), 'Not received yet');
  assert.equal(validateParts(4, [{ condition: 'opened_sellable', qty: 3 }, { condition: 'opened_unsellable', qty: 1 }]), null);
  assert.equal(validateParts(4, [{ condition: 'opened_sellable', qty: 3 }, { condition: 'opened_unsellable', qty: 2 }]), 'The conditions must add up to the quantity received (4)');
  assert.equal(validateParts(1, [{ condition: '', qty: 1 }]), 'Choose a condition for each part');
});

test('RET-02 AC1 / RET-03 AC5: a return\'s page: receive (by the signed-in person), actions per part, history', () => {
  assert.ok(existsSync('app/(app)/returns/[id]/page.tsx'));
  const f = read('app/(app)/returns/forms.tsx');
  assert.match(f, /export function ReceiveForm/);
  assert.match(f, /export function ActionForm/);
  assert.doesNotMatch(f, /name="received_by"/, 'Received by is never typed in');
  const a = read('app/(app)/returns/actions.ts');
  for (const fn of ['receive_return', 'action_return_part', 'mark_refurbished', 'mark_sent_fba']) assert.match(a, new RegExp(fn));
});

test('RET-03 AC4: a "To send to FBA" list', () => {
  assert.match(read('app/(app)/returns/fba/page.tsx'), /v_returns_to_fba/);
});

test('RET-04 AC1: return reasons for a date range: per reason, product and platform', () => {
  const rows = [
    { return_reason: "Doesn't fit", product_name: 'Mercedes emblem', platform: 'EBAY', qty: 1, tracking_date: '2026-11-23' },
    { return_reason: "Doesn't fit", product_name: 'Wheel nuts', platform: 'EBAY', qty: 2, tracking_date: '2026-11-24' },
    { return_reason: 'Item defective', product_name: 'Mercedes emblem', platform: 'AMAZON_FBM', qty: 1, tracking_date: '2026-11-25' },
    { return_reason: 'Ordered the wrong item', product_name: 'Dental kit', platform: 'SHOPIFY', qty: 1, tracking_date: '2026-11-02' },
    { return_reason: "Buyer didn't pick up the package", product_name: 'Dental kit', platform: 'EBAY', qty: 1, tracking_date: '2026-10-30' },
    { return_reason: null, product_name: 'Rat traps', platform: 'EBAY', qty: 1, tracking_date: '2026-11-26' },
  ];
  const r = reasonsReport(rows, '2026-11-01', '2026-11-30');
  assert.deepEqual(r.byReason, [{ key: "Doesn't fit", returns: 2, units: 3 }, { key: 'Item defective', returns: 1, units: 1 }, { key: 'No reason given', returns: 1, units: 1 }, { key: 'Ordered the wrong item', returns: 1, units: 1 }]);
  assert.deepEqual(r.byProduct[0], { key: 'Mercedes emblem', returns: 2, units: 2 });
  assert.deepEqual(r.byPlatform.map((x) => [x.key, x.returns]), [['EBAY', 3], ['AMAZON_FBM', 1], ['SHOPIFY', 1]]);
  assert.match(read('app/(app)/returns/reasons/page.tsx'), /reasonsReport\(/);
});

test('Settings: the lists and the day settings are admin settings, not fixed in the code', () => {
  const s = read('app/(app)/returns/settings/page.tsx');
  assert.match(s, /if \(!isAdmin\(me\)\) redirect/);
  assert.match(s, /return_lists/);
  for (const k of ['returns_chase_days', 'frequent_returns_count', 'frequent_returns_days']) assert.match(s, new RegExp(k));
});
