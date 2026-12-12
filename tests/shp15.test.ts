import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dueForRefresh, normaliseStatus, parseTrackInfo, statusLabel, trackingLink, deliveredNotReceived } from '../lib/tracking.ts';

const read = (p: string) => readFileSync(p, 'utf8');

// a 17TRACK v2.2 gettrackinfo answer (trimmed)
const answer = {
  code: 0,
  data: {
    accepted: [{
      number: 'AB123456789GB', carrier: 11031,
      track_info: {
        latest_status: { status: 'Delivered', sub_status: 'Delivered_Other' },
        latest_event: { time_iso: '2026-12-12T10:41:00+00:00', description: 'Delivered', location: 'MILTON KEYNES' },
        tracking: { providers: [{ provider: { name: 'Royal Mail' }, events: [
          { time_iso: '2026-12-12T10:41:00+00:00', description: 'Delivered', location: 'MILTON KEYNES' },
          { time_iso: '2026-12-12T06:02:00+00:00', description: 'Out for delivery', location: 'MILTON KEYNES DO' },
          { time_iso: '2026-12-11T19:15:00+00:00', description: 'Item received', location: 'HEATHROW WORLDWIDE DC' },
        ] }] },
      },
    }, {
      number: '1Z999AA10123456784', carrier: 100002,
      track_info: { latest_status: { status: 'InTransit' }, latest_event: { time_iso: '2026-12-11T08:00:00Z', description: 'Departed from facility', location: 'East Midlands' },
        tracking: { providers: [{ provider: { name: 'UPS' }, events: [] }] } },
    }],
    rejected: [{ number: 'XX1', error: { code: -18019909, message: 'No tracking information at this time.' } }],
  },
};

// ---------------------------------------------------------------- SHP-15: live tracking of a box's UK tracking number
test('SHP-15 AC1: the carrier, status and latest update are read from the tracking service; the carrier is worked out from the number', () => {
  const r = parseTrackInfo(answer);
  const rm = r.find((x) => x.number === 'AB123456789GB')!;
  assert.equal(rm.carrier, 'Royal Mail');
  assert.equal(rm.status, 'delivered');
  assert.equal(rm.lastEvent, 'Delivered');
  assert.equal(rm.lastLocation, 'MILTON KEYNES');
  assert.equal(rm.lastEventAt, '2026-12-12T10:41:00+00:00');
  assert.equal(rm.deliveredAt, '2026-12-12T10:41:00+00:00');
  assert.equal(rm.events.length, 3);
  const ups = r.find((x) => x.number === '1Z999AA10123456784')!;
  assert.equal(ups.carrier, 'UPS'); assert.equal(ups.status, 'in_transit'); assert.equal(ups.deliveredAt, null);
  const none = r.find((x) => x.number === 'XX1')!;
  assert.equal(none.status, 'not_found'); assert.equal(none.error, 'No tracking information at this time.');
});

test('SHP-15 AC1: every status the service gives has a plain label', () => {
  const map: Record<string, string> = { NotFound: 'not_found', InfoReceived: 'info_received', InTransit: 'in_transit', Expired: 'expired',
    AvailableForPickup: 'ready_for_pickup', OutForDelivery: 'out_for_delivery', DeliveryFailure: 'failed_attempt', Delivered: 'delivered', Exception: 'exception' };
  for (const [k, v] of Object.entries(map)) assert.equal(normaliseStatus(k), v);
  assert.equal(normaliseStatus('Something new'), 'unknown');
  assert.equal(statusLabel('out_for_delivery'), 'Out for delivery');
  assert.equal(statusLabel('info_received'), 'Label created, not collected yet');
  assert.equal(statusLabel('exception'), 'Problem: check with the carrier');
});

test('SHP-15 AC2: boxes on their way are refreshed every 4 hours until delivered; received, closed or cancelled boxes are not', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const box = { status: 'in_transit', tracking_no: 'AB123456789GB', tracking_status: 'in_transit', checked_at: '2026-12-12T07:00:00Z', registered_at: '2026-12-01T00:00:00Z' };
  assert.equal(dueForRefresh(box, now), true, '5 hours since the last check');
  assert.equal(dueForRefresh({ ...box, checked_at: '2026-12-12T09:00:00Z' }, now), false, '3 hours: not yet');
  assert.equal(dueForRefresh({ ...box, checked_at: null, tracking_status: null, registered_at: null }, now), true, 'never checked');
  assert.equal(dueForRefresh({ ...box, tracking_status: 'delivered' }, now), false, 'delivered: stops');
  assert.equal(dueForRefresh({ ...box, status: 'received' }, now), false, 'received: stops');
  assert.equal(dueForRefresh({ ...box, tracking_no: null }, now), false, 'no tracking number');
  assert.equal(dueForRefresh({ ...box, registered_at: '2026-10-01T00:00:00Z' }, now), false, 'gives up after 60 days');
});

test('SHP-15 AC3: delivered by the carrier but not received in CIMS is pointed out', () => {
  assert.equal(deliveredNotReceived({ status: 'in_transit', tracking_status: 'delivered' }), true);
  assert.equal(deliveredNotReceived({ status: 'received', tracking_status: 'delivered' }), false);
  assert.equal(deliveredNotReceived({ status: 'in_transit', tracking_status: 'in_transit' }), false);
  const list = read('app/(app)/shipments/page.tsx');
  assert.match(list, /<TrackingChip /);
  assert.match(list, /tracking:shipment_tracking\(status, carrier\)/);
});

test('SHP-15 AC4: a link to the carrier\'s own tracking page, or to 17TRACK for any other carrier', () => {
  assert.equal(trackingLink('Royal Mail', 'AB123456789GB'), 'https://www.royalmail.com/track-your-item#/tracking-results/AB123456789GB');
  assert.equal(trackingLink('Evri', 'H01ABC'), 'https://www.evri.com/track/parcel/H01ABC');
  assert.equal(trackingLink('DPD UK', '15501234567890'), 'https://track.dpd.co.uk/parcels/15501234567890');
  assert.equal(trackingLink('UPS', '1Z9'), 'https://www.ups.com/track?tracknum=1Z9');
  assert.equal(trackingLink(null, 'A B/1'), 'https://t.17track.net/en#nums=A%20B%2F1');
});

test('SHP-15 AC1/AC2/AC5: saving a tracking number starts tracking; a daily job, opening Shipments or a box, and a Refresh button update it; the key stays on the server', () => {
  const actions = read('app/(app)/shipments/actions.ts');
  assert.match(actions, /after\(\(\) => syncTracking\(/, 'tracking starts when a box with a tracking number is saved');
  assert.match(actions, /export async function refreshTracking\(/);
  const cron = read('app/api/cron/tracking/route.ts');
  assert.match(cron, /req\.headers\.get\('authorization'\) !== `Bearer \$\{secret\}`/);
  assert.match(cron, /syncTracking\(admin, 'due'\)/);
  // changed 15 Dec 2026: Vercel's Hobby plan refuses to deploy a job that runs more than once a day (the 4-hourly job broke the
  // deploys of #68 and #69), so the job runs daily and opening Shipments or a box refreshes boxes not checked for 4 hours
  assert.match(read('vercel.json'), /"path": "\/api\/cron\/tracking", "schedule": "\d+ \d+ \* \* \*"/);
  for (const f of ['app/(app)/shipments/page.tsx', 'app/(app)/shipments/[id]/page.tsx'])
    assert.match(read(f), /after\(\(\) => syncTracking\(adminClient\(\), 'due'\)/, f);
  const sync = read('lib/tracking-sync.ts');
  assert.match(sync, /process\.env\.TRACK17_API_KEY/);
  assert.doesNotMatch(sync + read('lib/tracking.ts'), /NEXT_PUBLIC_TRACK/, 'the key is never sent to the browser');
  for (const f of ['components/Tracking.tsx']) assert.doesNotMatch(read(f), /tracking-sync/, 'no browser code imports the sync');
  assert.match(sync, /rpc\('store_tracking'/);
  const page = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(page, /<TrackingCard /);
  assert.match(read('components/Tracking.tsx'), /Live tracking isn&apos;t switched on yet/);
});

test('SHP-15: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| SHP-15 \|/); assert.match(r, /### SHP-15/); assert.match(g, /SHP-15/); assert.match(g, /TRACK17_API_KEY/);
});

test('Deploys: every scheduled job runs at most once a day (Vercel Hobby refuses to deploy anything more frequent)', () => {
  const crons = JSON.parse(read('vercel.json')).crons as { path: string; schedule: string }[];
  for (const c of crons) {
    const [min, hour] = c.schedule.split(' ');
    assert.match(min, /^\d+$/, `${c.path}: one minute of the hour`);
    assert.match(hour, /^\d+$/, `${c.path}: one hour of the day`);
  }
});
