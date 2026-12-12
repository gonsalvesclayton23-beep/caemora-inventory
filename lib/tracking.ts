// SHP-15: live tracking of a box's UK tracking number through 17TRACK (one service for Royal Mail, Parcelforce, Evri,
// DPD, DX, UPS, Yodel, InPost, DHL, FedEx ...; it works out the carrier from the number). Pure helpers; the calls are in
// lib/tracking-sync.ts (server only).

export const TRACK17_BASE = 'https://api.17track.net/track/v2.2';

export type TrackStatus = 'pending' | 'not_found' | 'info_received' | 'in_transit' | 'ready_for_pickup' | 'out_for_delivery'
  | 'failed_attempt' | 'delivered' | 'exception' | 'expired' | 'unknown';

const FROM_17: Record<string, TrackStatus> = {
  NotFound: 'not_found', InfoReceived: 'info_received', InTransit: 'in_transit', Expired: 'expired', AvailableForPickup: 'ready_for_pickup',
  OutForDelivery: 'out_for_delivery', DeliveryFailure: 'failed_attempt', Delivered: 'delivered', Exception: 'exception',
};
export const normaliseStatus = (s: string | null | undefined): TrackStatus => (s && FROM_17[s]) || 'unknown';

const LABELS: Record<TrackStatus, string> = {
  pending: 'Waiting for the first update', not_found: 'No updates from the carrier yet', info_received: 'Label created, not collected yet',
  in_transit: 'In transit', ready_for_pickup: 'Ready to collect', out_for_delivery: 'Out for delivery', failed_attempt: 'Delivery attempted, not delivered',
  delivered: 'Delivered', exception: 'Problem: check with the carrier', expired: 'No updates for a long time', unknown: 'Status unknown',
};
export const statusLabel = (s: string | null | undefined) => LABELS[(s ?? 'unknown') as TrackStatus] ?? LABELS.unknown;
export const statusTone = (s: string | null | undefined): 'green' | 'blue' | 'amber' | 'red' | 'grey' =>
  s === 'delivered' ? 'green' : s === 'out_for_delivery' || s === 'in_transit' || s === 'ready_for_pickup' ? 'blue'
    : s === 'failed_attempt' || s === 'exception' ? 'red' : s === 'expired' ? 'amber' : 'grey';

export interface TrackEvent { at: string | null; description: string; location: string | null }
export interface TrackResult {
  number: string; carrier: string | null; status: TrackStatus; statusText: string | null; lastEvent: string | null; lastLocation: string | null;
  lastEventAt: string | null; deliveredAt: string | null; events: TrackEvent[]; error: string | null;
}

/** Reads a 17TRACK gettrackinfo answer: accepted numbers with their status and updates; rejected ones as "no updates yet". */
export function parseTrackInfo(json: any): TrackResult[] {
  const out: TrackResult[] = [];
  for (const a of json?.data?.accepted ?? []) {
    const ti = a.track_info ?? {};
    const provider = (ti.tracking?.providers ?? [])[0];
    const status = normaliseStatus(ti.latest_status?.status);
    const last = ti.latest_event ?? null;
    const events: TrackEvent[] = (provider?.events ?? []).slice(0, 50)
      .map((e: any) => ({ at: e.time_iso ?? e.time_utc ?? null, description: String(e.description ?? ''), location: e.location || null }));
    out.push({
      number: String(a.number), carrier: provider?.provider?.name ?? null, status, statusText: ti.latest_status?.sub_status ?? null,
      lastEvent: last?.description ?? null, lastLocation: last?.location || null, lastEventAt: last?.time_iso ?? last?.time_utc ?? null,
      deliveredAt: status === 'delivered' ? (last?.time_iso ?? last?.time_utc ?? null) : null, events, error: null,
    });
  }
  for (const r of json?.data?.rejected ?? []) {
    out.push({ number: String(r.number), carrier: null, status: 'not_found', statusText: null, lastEvent: null, lastLocation: null,
      lastEventAt: null, deliveredAt: null, events: [], error: r.error?.message ?? 'Not found' });
  }
  return out;
}

export const REFRESH_HOURS = 4;
export const GIVE_UP_DAYS = 60;
const FINISHED: string[] = ['delivered', 'expired'];

/** AC2: a box on its way is checked every 4 hours until the carrier says delivered (or 60 days pass). */
export function dueForRefresh(b: { status: string; tracking_no: string | null; tracking_status: string | null; checked_at: string | null; registered_at: string | null }, now = new Date()) {
  if (!b.tracking_no?.trim() || b.status !== 'in_transit') return false;
  if (b.tracking_status && FINISHED.includes(b.tracking_status)) return false;
  if (b.registered_at && now.getTime() - new Date(b.registered_at).getTime() > GIVE_UP_DAYS * 864e5) return false;
  return !b.checked_at || now.getTime() - new Date(b.checked_at).getTime() >= (REFRESH_HOURS - 0.25) * 36e5;
}

/** AC3: the carrier has delivered it but nobody has received the box in CIMS yet. */
export const deliveredNotReceived = (b: { status: string; tracking_status: string | null | undefined }) =>
  b.tracking_status === 'delivered' && b.status === 'in_transit';

/** AC4: the carrier's own tracking page for the common UK carriers, else 17TRACK's page (works for any carrier). */
export function trackingLink(carrier: string | null | undefined, number: string): string {
  const n = encodeURIComponent(number.trim());
  const c = (carrier ?? '').toLowerCase();
  if (c.includes('royal mail')) return `https://www.royalmail.com/track-your-item#/tracking-results/${n}`;
  if (c.includes('parcelforce')) return `https://www.parcelforce.com/track-trace?trackNumber=${n}`;
  if (c.includes('evri') || c.includes('hermes')) return `https://www.evri.com/track/parcel/${n}`;
  if (c.startsWith('dpd')) return `https://track.dpd.co.uk/parcels/${n}`;
  if (c === 'ups' || c.startsWith('ups ')) return `https://www.ups.com/track?tracknum=${n}`;
  if (c.includes('yodel')) return `https://www.yodel.co.uk/tracking/${n}`;
  return `https://t.17track.net/en#nums=${n}`;
}
