// SHP-15: asks 17TRACK for the latest on boxes' tracking numbers and stores it (server only: the key never reaches the
// browser, and only the service key may store results).
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { dueForRefresh, parseTrackInfo, TRACK17_BASE } from './tracking';

export const trackingEnabled = () => !!process.env.TRACK17_API_KEY;

/** The Supabase client with the service key (needed to store results). Null when the key isn't set. */
export function adminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } }) : null;
}

async function call17(path: 'register' | 'gettrackinfo', numbers: string[]) {
  const res = await fetch(`${TRACK17_BASE}/${path}`, {
    method: 'POST', cache: 'no-store',
    headers: { '17token': process.env.TRACK17_API_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify(numbers.map((number) => ({ number }))),
  });
  if (!res.ok) throw new Error(`17TRACK ${path} answered ${res.status}`);
  return res.json();
}

/**
 * Brings tracking up to date for the given boxes, or for every box due a refresh ('due': on its way, not delivered,
 * not checked for 4 hours). New numbers are registered first (17TRACK then watches them). Returns how many were stored.
 */
export async function syncTracking(admin: SupabaseClient | null, which: number[] | 'due'): Promise<{ stored: number; error?: string }> {
  if (!trackingEnabled()) return { stored: 0, error: 'TRACK17_API_KEY is not set in Vercel' };
  if (!admin) return { stored: 0, error: 'SUPABASE_SERVICE_ROLE_KEY is not set in Vercel' };
  let q = admin.from('shipments').select('id, status, tracking_no, shipment_tracking(status, checked_at, registered_at, tracking_no)').not('tracking_no', 'is', null);
  if (which !== 'due') q = q.in('id', which.length ? which : [-1]);
  else q = q.eq('status', 'in_transit');
  const { data, error } = await q.limit(500);
  if (error) return { stored: 0, error: error.message };

  const boxes = (data ?? []).map((b: any) => {
    const t = Array.isArray(b.shipment_tracking) ? b.shipment_tracking[0] : b.shipment_tracking;
    return { id: b.id as number, status: b.status as string, tracking_no: String(b.tracking_no).trim(), tracking_status: t?.status ?? null,
             checked_at: t?.checked_at ?? null, registered_at: t?.registered_at ?? null, known: !!t };
  }).filter((b) => b.tracking_no && (which !== 'due' || dueForRefresh(b)));
  if (!boxes.length) return { stored: 0 };

  let stored = 0;
  try {
    for (let i = 0; i < boxes.length; i += 40) {          // 17TRACK takes up to 40 numbers a call
      const batch = boxes.slice(i, i + 40);
      const fresh = batch.filter((b) => !b.known).map((b) => b.tracking_no);
      if (fresh.length) await call17('register', fresh);  // "already registered" comes back as rejected, which is fine
      const results = parseTrackInfo(await call17('gettrackinfo', [...new Set(batch.map((b) => b.tracking_no))]));
      const byNo = new Map(results.map((r) => [r.number.toUpperCase(), r]));
      const rows = batch.map((b) => {
        const r = byNo.get(b.tracking_no.toUpperCase());
        return {
          shipment_id: b.id, tracking_no: b.tracking_no, carrier: r?.carrier ?? null, status: r?.status ?? 'pending', status_text: r?.statusText ?? null,
          last_event: r?.lastEvent ?? null, last_location: r?.lastLocation ?? null, last_event_at: r?.lastEventAt ?? null,
          delivered_at: r?.deliveredAt ?? null, events: r?.events ?? [], error: r?.error ?? null,
        };
      });
      const { data: n, error: e } = await admin.rpc('store_tracking', { p_rows: rows });
      if (e) return { stored, error: e.message };
      stored += Number(n ?? 0);
    }
  } catch (e) {
    return { stored, error: e instanceof Error ? e.message : String(e) };
  }
  return { stored };
}
