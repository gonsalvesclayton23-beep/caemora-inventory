// RET-01..RET-05: customer returns and Amazon removals: filters, tracking links, the received text, the condition split and
// the return-reasons report. The lists themselves (conditions, actions, carriers, platforms, reasons) are admin settings
// in the database (return_lists); the tracking pages here are only the fallback when a carrier has none set.

export const RETURN_STATUSES = [
  { key: 'in_transit', label: 'In transit' }, { key: 'received', label: 'Received' },
  { key: 'actioned', label: 'Actioned' }, { key: 'not_received', label: 'Not received' },
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number]['key'];
export const statusLabel = (s: string) => RETURN_STATUSES.find((x) => x.key === s)?.label ?? s;

export interface ReturnFilters { kind: 'customer' | 'removal'; company: string | null; platform: string | null; status: ReturnStatus | null; month: string | null; q: string | null }

/** RET-01 AC3: the tab (Customer returns or Amazon removals) and its filters, from the address. */
export function parseReturnFilters(sp: Record<string, string | undefined>): ReturnFilters {
  const v = (x?: string) => (x && x.trim() ? x.trim() : null);
  const status = RETURN_STATUSES.some((s) => s.key === sp.status) ? (sp.status as ReturnStatus) : null;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? `${sp.month}-01` : null;
  return { kind: sp.tab === 'removals' ? 'removal' : 'customer', company: v(sp.company), platform: v(sp.platform), status, month, q: v(sp.q) };
}

const DEFAULT_TRACK: Record<string, string> = {
  royal_mail: 'https://www.royalmail.com/track-your-item#/tracking-results/{n}',
  evri: 'https://www.evri.com/track/parcel/{n}',
  dpd: 'https://track.dpd.co.uk/parcels/{n}',
  parcelforce: 'https://www.parcelforce.com/track-trace?trackNumber={n}',
  ups: 'https://www.ups.com/track?tracknum={n}',
};

/** RET-01 AC4: the carrier's tracking page for a number (the template set in Settings, else the usual page); none for "Other". */
export function trackingUrl(carrier: string | null | undefined, number: string | null | undefined, template?: string | null): string | null {
  const n = (number ?? '').replace(/\s+/g, '');
  const t = template ?? (carrier ? DEFAULT_TRACK[carrier] : undefined);
  return n && t ? t.replace('{n}', encodeURIComponent(n)) : null;
}

/** The sheets write the carrier in brackets after the number: "QD366867338GB(ROYAL_TRACKED)". */
export function cleanTracking(raw: string | null | undefined): { number: string; carrier: string | null } {
  const s = (raw ?? '').trim();
  const m = s.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  const number = (m ? m[1] : s).trim();
  const tag = (m?.[2] ?? '').toUpperCase();
  const carrier = !tag ? null : /ROYAL/.test(tag) ? 'royal_mail' : /UPS/.test(tag) ? 'ups' : /HERMES|EVRI/.test(tag) ? 'evri'
    : /DPD/.test(tag) ? 'dpd' : /PARCELFORCE/.test(tag) ? 'parcelforce' : 'other';
  return { number, carrier };
}

/** RET-02 AC2: "Received: 1 of 2, 1 short". */
export function receivedText(r: { received_qty: number | null; expected_qty: number }): string {
  if (r.received_qty == null) return 'Not received yet';
  const short = r.expected_qty - r.received_qty;
  return `Received: ${r.received_qty} of ${r.expected_qty}${short > 0 ? `, ${short} short` : ''}`;
}

/** RET-02 AC4: the received quantity split across conditions must add up (the database checks the same). */
export function validateParts(received: number, parts: { condition: string; qty: number }[]): string | null {
  if (parts.some((p) => !p.condition)) return 'Choose a condition for each part';
  if (parts.some((p) => !(Number.isInteger(p.qty) && p.qty > 0))) return 'Each part needs a quantity of 1 or more';
  const sum = parts.reduce((t, p) => t + p.qty, 0);
  return sum === received ? null : `The conditions must add up to the quantity received (${received})`;
}

type ReasonRow = { return_reason: string | null; product_name: string | null; platform: string | null; qty: number; tracking_date: string | null };
const tally = (rows: ReasonRow[], key: (r: ReasonRow) => string) => {
  const m = new Map<string, { key: string; returns: number; units: number }>();
  for (const r of rows) { const k = key(r); const x = m.get(k) ?? m.set(k, { key: k, returns: 0, units: 0 }).get(k)!; x.returns++; x.units += Number(r.qty); }
  return [...m.values()].sort((a, b) => b.returns - a.returns || a.key.localeCompare(b.key));
};

/** RET-04 AC1: customer returns in a date range, counted per reason, per product and per platform (most first). */
export function reasonsReport(rows: ReasonRow[], from: string, to: string) {
  const inRange = rows.filter((r) => r.tracking_date && r.tracking_date.slice(0, 10) >= from && r.tracking_date.slice(0, 10) <= to);
  return {
    total: inRange.length,
    byReason: tally(inRange, (r) => r.return_reason?.trim() || 'No reason given'),
    byProduct: tally(inRange, (r) => r.product_name?.trim() || 'Not in catalogue'),
    byPlatform: tally(inRange, (r) => r.platform || 'Unknown'),
  };
}

// ---------------------------------------------------------------- RET-06: Amazon removal orders
export const REMOVAL_TYPES = [
  { key: 'return', label: 'Return to address', note: 'shipped back to us, in one or more parcels' },
  { key: 'disposal', label: 'Disposal', note: 'Amazon destroys it; nothing comes back' },
  { key: 'liquidation', label: 'Liquidation', note: 'Amazon sells it off and pays a little' },
] as const;
export const REMOVAL_STATUSES = [{ key: 'in_process', label: 'In process' }, { key: 'completed', label: 'Completed' }, { key: 'cancelled', label: 'Cancelled' }] as const;
export const removalTypeLabel = (k: string) => REMOVAL_TYPES.find((t) => t.key === k)?.label ?? k;
export const removalStatusLabel = (k: string) => REMOVAL_STATUSES.find((t) => t.key === k)?.label ?? k;

/** RET-06: what is left to ship on a product of a removal order (cancelled units stay at Amazon; disposed ones are losses). */
export const outstanding = (l: { requested_qty: number; cancelled_qty: number; disposed_qty: number; shipped_qty: number }) =>
  Math.max(l.requested_qty - l.cancelled_qty - l.disposed_qty - l.shipped_qty, 0);

/** RET-06: a removal order's product line must add up: cancelled + disposed can't be more than requested. */
export function validateRemovalLine(l: { requested: string; cancelled: string; disposed: string }): string | null {
  const n = (s: string) => (s.trim() === '' ? 0 : Number(s));
  const r = Number(l.requested), c = n(l.cancelled), d = n(l.disposed);
  if (!(Number.isInteger(r) && r > 0)) return 'Enter the requested quantity, 1 or more';
  if (![c, d].every((x) => Number.isInteger(x) && x >= 0)) return 'Quantities are whole numbers, 0 or more';
  if (c + d > r) return `Cancelled and disposed can't be more than requested (${r})`;
  return null;
}

// ---------------------------------------------------------------- RET-07: how the buyer was refunded
export const REFUND_TYPES = [
  { key: 'after_inspection', label: 'After we inspected it' },
  { key: 'first_scan', label: 'Refund on first scan (prepaid label)' },
  { key: 'returnless', label: 'Returnless refund (nothing comes back)' },
] as const;
export const refundTypeLabel = (k: string | null) => REFUND_TYPES.find((t) => t.key === k)?.label ?? '—';

/** RET-07 AC2: the platform's claim: SAFE-T claim (Amazon FBM), eBay case (eBay), otherwise a platform case. */
export const platformClaim = (platform: string | null) => (platform === 'AMAZON_FBM' ? 'SAFE-T claim' : platform === 'EBAY' ? 'eBay case' : 'Platform case');
