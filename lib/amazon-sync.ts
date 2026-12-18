// SHP-06: asks Amazon Seller Central about boxes' FBA shipments and stores the answers (server only: the keys never
// reach the browser, and only the service key may store results).
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  LWA_TOKEN_URL, SPAPI_EU, UK_MARKETPLACE, amazonError, connectedCompanies, dueForAmazon, parseItems, parseShipments, tokenEnvName,
  type AmazonShipment,
} from './amazon';

class AmazonError extends Error {}

async function accessToken(code: string): Promise<string> {
  const res = await fetch(LWA_TOKEN_URL, {
    method: 'POST', cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: process.env[tokenEnvName(code)]!.trim(),
      client_id: process.env.SPAPI_CLIENT_ID!.trim(), client_secret: process.env.SPAPI_CLIENT_SECRET!.trim(),
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new AmazonError(amazonError(code, res.status, body));
  return JSON.parse(body).access_token;
}

async function spGet(code: string, token: string, path: string, query: Record<string, string>): Promise<any> {
  const url = `${SPAPI_EU}${path}?${new URLSearchParams(query)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { cache: 'no-store', headers: { 'x-amz-access-token': token, accept: 'application/json' } });
    if (res.status === 429 && attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
    const body = await res.text();
    if (!res.ok) throw new AmazonError(amazonError(code, res.status, body));
    return JSON.parse(body);
  }
}

/** The status and items of the given FBA shipments in one company's Seller Central. */
export async function fetchShipments(code: string, ids: string[]): Promise<AmazonShipment[]> {
  const token = await accessToken(code);
  const out: AmazonShipment[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const found = parseShipments(await spGet(code, token, '/fba/inbound/v0/shipments',
      { QueryType: 'SHIPMENT', ShipmentIdList: batch.join(','), MarketplaceId: UK_MARKETPLACE }));
    const byId = new Map(found.map((s) => [s.id, s]));
    for (const id of batch) {
      const s = byId.get(id);
      if (!s) { out.push({ amazon_shipment_id: id, status: 'NOT_FOUND', fulfilment_centre: null, items: [] }); continue; }
      const items = [];
      let next: string | undefined;
      do {   // AC2 / AC3: units shipped and received per SKU
        const json = await spGet(code, token, `/fba/inbound/v0/shipments/${encodeURIComponent(id)}/items`,
          { MarketplaceId: UK_MARKETPLACE, ...(next ? { NextToken: next } : {}) });
        items.push(...parseItems(json));
        next = json?.payload?.NextToken || undefined;
      } while (next);
      out.push({ amazon_shipment_id: id, status: s.status, fulfilment_centre: s.fc, items });
    }
  }
  return out;
}

/**
 * Brings Amazon's status up to date for the given boxes, or for every box due ('due': connected, with an FBA ID, not
 * closed, not checked for an hour). One call per company; a company Amazon doesn't answer is recorded (AC4).
 */
export async function syncAmazon(admin: SupabaseClient | null, which: number[] | 'due'): Promise<{ stored: number; error?: string }> {
  const companies = connectedCompanies();
  if (!companies.length) return { stored: 0 };
  if (!admin) return { stored: 0, error: 'SUPABASE_SERVICE_ROLE_KEY is not set in Vercel' };
  let q = admin.from('shipments')
    .select('id, status, company_code, amazon_shipment_id, created_on, destination, amazon_inbound(amazon_status, checked_at)')
    .not('amazon_shipment_id', 'is', null).in('company_code', companies).neq('destination', 'home');
  if (which !== 'due') q = q.in('id', which.length ? which : [-1]);
  const { data, error } = await q.order('id', { ascending: false }).limit(500);
  if (error) return { stored: 0, error: error.message };

  const due = (data ?? []).map((b: any) => {
    const a = Array.isArray(b.amazon_inbound) ? b.amazon_inbound[0] : b.amazon_inbound;
    return { ...b, amazon_shipment_id: String(b.amazon_shipment_id).trim().toUpperCase(), amazon_status: a?.amazon_status ?? null, checked_at: a?.checked_at ?? null };
  }).filter((b) => which !== 'due' || dueForAmazon(b));

  let stored = 0; const errors: string[] = [];
  for (const code of companies) {
    const ids = [...new Set(due.filter((b) => b.company_code === code).map((b) => b.amazon_shipment_id))];
    if (!ids.length && which !== 'due') continue;
    let rows: AmazonShipment[] = []; let problem: string | null = null;
    try { if (ids.length) rows = await fetchShipments(code, ids); }
    catch (e) { problem = e instanceof Error ? e.message : String(e); errors.push(`${code}: ${problem}`); }
    if (!ids.length && !problem) continue;
    const { data: n, error: e } = await admin.rpc('store_amazon_inbound', { p_company: code, p_rows: rows, p_error: problem });
    if (e) errors.push(`${code}: ${e.message}`);
    stored += Number(n ?? 0);
  }
  return errors.length ? { stored, error: errors.join(' ') } : { stored };
}
