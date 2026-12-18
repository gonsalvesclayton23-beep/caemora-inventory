// SHP-06: FBA box status and units received from Amazon Seller Central (Selling Partner API, Fulfillment Inbound v0).
// Pure helpers; the calls are in lib/amazon-sync.ts (server only). Each company has its own Seller Central account and
// its own key in Vercel (SPAPI_REFRESH_TOKEN_<CODE>); the app's own keys are SPAPI_CLIENT_ID and SPAPI_CLIENT_SECRET.

export const LWA_TOKEN_URL = 'https://api.amazon.com/auth/o2/token';
export const SPAPI_EU = 'https://sellingpartnerapi-eu.amazon.com';
export const UK_MARKETPLACE = 'A1F83G8C2ARO7P';
/** The companies that sell on Amazon with their own Seller Central account. */
export const AMAZON_COMPANIES = ['CMR', 'ARC', 'GOE'] as const;
export const REFRESH_MINUTES = 60;        // AC1: a box is never more than an hour behind when someone looks at it
export const GIVE_UP_DAYS = 180;          // a box Amazon never closes stops being asked about after six months

export const tokenEnvName = (code: string) => `SPAPI_REFRESH_TOKEN_${code.toUpperCase()}`;

type Env = Record<string, string | undefined>;
/** AC5: a company is connected when the app's keys and that company's key are all in Vercel. */
export function isConnected(code: string | null | undefined, env: Env = process.env): boolean {
  if (!code || !env.SPAPI_CLIENT_ID || !env.SPAPI_CLIENT_SECRET) return false;
  return !!env[tokenEnvName(code)]?.trim();
}
export const connectedCompanies = (env: Env = process.env) => AMAZON_COMPANIES.filter((c) => isConnected(c, env));

export type AmazonStatus = 'WORKING' | 'READY_TO_SHIP' | 'SHIPPED' | 'IN_TRANSIT' | 'DELIVERED' | 'CHECKED_IN' | 'RECEIVING'
  | 'CLOSED' | 'CANCELLED' | 'DELETED' | 'ERROR' | 'NOT_FOUND';

const LABELS: Record<AmazonStatus, string> = {
  WORKING: 'Created, not sent yet', READY_TO_SHIP: 'Ready to ship', SHIPPED: 'Collected by the carrier', IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered to Amazon', CHECKED_IN: 'Checked in at Amazon', RECEIVING: 'Receiving', CLOSED: 'Closed: all received',
  CANCELLED: 'Cancelled', DELETED: 'Deleted', ERROR: 'Problem on Amazon', NOT_FOUND: 'Not found on Amazon',
};
/** AC1: e.g. "Receiving (Amazon)". */
export const amazonLabel = (s: string | null | undefined) => `${LABELS[(s ?? '') as AmazonStatus] ?? 'Unknown'} (Amazon)`;
export const amazonTone = (s: string | null | undefined): 'green' | 'blue' | 'amber' | 'red' | 'grey' =>
  s === 'CLOSED' ? 'green' : s === 'RECEIVING' || s === 'CHECKED_IN' || s === 'DELIVERED' ? 'blue'
    : s === 'IN_TRANSIT' || s === 'SHIPPED' || s === 'READY_TO_SHIP' ? 'blue'
    : s === 'ERROR' || s === 'NOT_FOUND' || s === 'CANCELLED' || s === 'DELETED' ? 'red' : 'grey';

const FINISHED = ['CLOSED', 'CANCELLED', 'DELETED'];

export interface DueBox {
  status: string; company_code: string | null; amazon_shipment_id: string | null; created_on: string | null;
  amazon_status: string | null; checked_at: string | null;
}
/** Which boxes to ask Amazon about: connected, with an FBA ID, not finished, not checked in the last hour. */
export function dueForAmazon(b: DueBox, now = new Date(), env: Env = process.env): boolean {
  if (!b.amazon_shipment_id?.trim() || !isConnected(b.company_code, env)) return false;
  if (b.status !== 'in_transit' && (!b.amazon_status || FINISHED.includes(b.amazon_status))) return false;
  if (b.amazon_status && FINISHED.includes(b.amazon_status)) return false;
  if (b.created_on && now.getTime() - new Date(b.created_on).getTime() > GIVE_UP_DAYS * 86_400_000) return false;
  return !b.checked_at || now.getTime() - new Date(b.checked_at).getTime() >= REFRESH_MINUTES * 60_000;
}

export interface AmazonItem { sku: string; fnsku: string | null; shipped: number; received: number }
export interface AmazonShipment { amazon_shipment_id: string; status: string; fulfilment_centre: string | null; items: AmazonItem[] }

/** Reads getShipments: [{id, status, fulfilment centre}]. */
export function parseShipments(json: any): { id: string; status: string; fc: string | null }[] {
  return (json?.payload?.ShipmentData ?? []).map((s: any) => ({
    id: String(s.ShipmentId ?? '').toUpperCase(), status: String(s.ShipmentStatus ?? 'ERROR').toUpperCase(), fc: s.DestinationFulfillmentCenterId ?? null,
  })).filter((s: { id: string }) => s.id);
}
/** Reads getShipmentItemsByShipmentId: the units shipped and received per SKU. */
export function parseItems(json: any): AmazonItem[] {
  return (json?.payload?.ItemData ?? []).map((i: any) => ({
    sku: String(i.SellerSKU ?? ''), fnsku: i.FulfillmentNetworkSKU ?? null,
    shipped: Number(i.QuantityShipped ?? 0) || 0, received: Number(i.QuantityReceived ?? 0) || 0,
  }));
}

/** Amazon's own words from an error answer, e.g. "QuotaExceeded: You exceeded your quota…" (no keys are ever in it). */
export function amazonSays(body: string): string {
  try {
    const j = JSON.parse(body);
    const e = j?.errors?.[0];
    const text = e ? [e.code, e.message].filter(Boolean).join(': ') : [j?.error, j?.error_description].filter(Boolean).join(': ');
    return String(text).slice(0, 200);
  } catch { return ''; }
}

/** UI-09 / SHP-06: background checks wait their turn, so pages opened together don't all ask Amazon at once. */
export const RETRY_AFTER_MINUTES = 2;          // since the last try
export const RETRY_AFTER_FAILURE_MINUTES = 10; // since a try Amazon refused
export function shouldTry(conn: { last_tried_at: string | null; last_error: string | null } | null, now = new Date(), pressed = false): boolean {
  if (pressed || !conn?.last_tried_at) return true;
  const mins = (now.getTime() - new Date(conn.last_tried_at).getTime()) / 60_000;
  return mins >= (conn.last_error ? RETRY_AFTER_FAILURE_MINUTES : RETRY_AFTER_MINUTES);
}

/** A plain-English reason when Amazon refuses (shown on the box and in the 24-hour warning). */
export function amazonError(code: string, status: number, body: string): string {
  if (/invalid_grant|unauthorized_client/i.test(body)) {
    return `Amazon no longer accepts ${code}'s key: in Seller Central → Apps and Services → Develop Apps, authorise CIMS again and replace ${tokenEnvName(code)} in Vercel.`;
  }
  if (/invalid_client/i.test(body)) return 'Amazon does not accept the app keys: check SPAPI_CLIENT_ID and SPAPI_CLIENT_SECRET in Vercel.';
  if (status === 403) return `Amazon refused access for ${code} (403${amazonSays(body) ? `: ${amazonSays(body)}` : ''}): check the app has the Amazon Fulfilment role and is authorised.`;
  const says = amazonSays(body);
  if (status === 429) return `Amazon asked CIMS to slow down (too many requests${says ? `: ${says}` : ''}); it is tried again in a few minutes.`;
  return `Amazon answered ${status}${says ? `: ${says}` : ''}.`;
}

/** What a box shows (AC1, AC4, AC5). */
export function amazonBoxView(b: { company_code: string | null; amazon_shipment_id: string | null; destination?: string | null },
  row: { amazon_status: string; checked_at: string; status_changed_at?: string | null; units_shipped: number | null; units_received: number | null; received_by_amazon?: boolean } | null,
  env: Env = process.env) {
  if (!b.amazon_shipment_id || b.destination === 'home') return null;
  if (!isConnected(b.company_code, env)) return { manual: true as const, label: 'Manual', note: `${b.company_code ?? 'This company'}'s Seller Central isn't connected: receive by hand.` };
  if (!row) return { manual: false as const, label: 'Waiting for Amazon', tone: 'grey' as const, checked_at: null, units: null };
  return {
    manual: false as const, label: amazonLabel(row.amazon_status), tone: amazonTone(row.amazon_status), checked_at: row.checked_at,
    units: row.units_shipped != null ? `${row.units_received ?? 0} of ${row.units_shipped} received` : null,
    fromAmazon: !!row.received_by_amazon,
  };
}

/** SHP-17: an Amazon shipment ID as typed on a box, e.g. "fba15mryzwhr " → FBA15MRYZWHR; blank clears it. */
export function checkFbaId(raw: string | null | undefined): { id: string | null } | { error: string } {
  const id = String(raw ?? '').replace(/\s+/g, '').toUpperCase();
  if (!id) return { id: null };
  if (!/^FBA[0-9A-Z]{5,12}$/.test(id)) return { error: `"${String(raw).trim()}" doesn't look like an Amazon shipment ID: it starts with FBA, e.g. FBA15MRYZWHR.` };
  return { id };
}
