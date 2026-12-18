import { byPurchaseNewestFirst, purchasedAt, purchasedLabel } from '@/lib/shipmentOrder';
import { after } from 'next/server';
import { adminClient, syncTracking } from '@/lib/tracking-sync';
import { syncAmazon } from '@/lib/amazon-sync';
import Link from 'next/link';
import { TrackingChip } from '@/components/Tracking';
import { AmazonChip } from '@/components/AmazonStatus';
import { amazonBoxView } from '@/lib/amazon';
import { Filters } from '@/components/Filters';
import { referenceData } from '@/lib/data';
import { getProfile, isSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, monthLabel } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shipments' };

const STATUS_LABEL: Record<string, string> = {
  in_transit: 'In transit', received: 'Received', received_partial: 'Received, short/defective', lost: 'Lost', cancelled: 'Cancelled', closed: 'Closed',
};
const STATUS_STYLE: Record<string, string> = {
  in_transit: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  received: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  received_partial: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
  lost: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  cancelled: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  closed: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200',
};

export default async function ShipmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  // SHP-15: boxes on their way not checked for 4 hours are refreshed in the background (the scheduled job only runs daily)
  after(() => syncTracking(adminClient(), 'due').then(() => undefined));
  after(() => syncAmazon(adminClient(), 'due').then(() => undefined));   // SHP-06 AC1: boxes not checked for an hour
  const { companies, periods } = await referenceData();
  const status = sp.status ?? 'all';   // SHP-12: every box to begin with
  const supabase = await createClient();

  let q = supabase.from('shipments')
    .select('id, period_month, company_code, channel, box_no, amazon_shipment_id, tracking_no, created_on, created_at, status, received_on, weight_kg, destination, tracking:shipment_tracking(status, carrier), amazon:amazon_inbound(amazon_status, checked_at, units_shipped, units_received), purchase_lines:shipment_items(qty, short_qty, defective_qty, purchase_line:purchase_lines(created_at)), bills:courier_invoice_boxes(courier_invoices(invoice_no))')
    // SHP-16: newest purchase first (sorted below by when the box's purchase was entered, not the date sent)
    .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1000);
  if (status !== 'all') q = q.eq('status', status);
  if (sp.month) q = q.eq('period_month', sp.month);
  if (sp.company) q = q.eq('company_code', sp.company);
  if (sp.q) { const t = sp.q.replace(/[%,()"\\]/g, ' ').trim(); q = q.or(`amazon_shipment_id.ilike."%${t}%",tracking_no.ilike."%${t}%",box_no.ilike."${t}"`); }
  const [{ data: shipments, error }, { data: pendingDel }] = await Promise.all([
    q,
    // SHP-09: boxes waiting for the super admin to approve deleting them
    supabase.from('v_shipment_deletion_requests').select('id, shipment_id, box_label, reason, requested_by_name, requested_at').eq('status', 'pending').order('requested_at'),
  ]);
  const waiting = new Set((pendingDel ?? []).map((d: any) => d.shipment_id));
  const today = Date.now();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Shipments</h1>
        {me.role !== 'viewer' && (
          <div className="flex gap-2">
            <Link href="/shipments/pack" className="btn-ghost border border-slate-300 dark:border-slate-700">Put in a box</Link>
            <Link href="/shipments/new" className="btn">+ New shipment</Link>
          </div>
        )}
      </div>
      {sp.deleted && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{sp.deleted} deleted. Its purchase lines are kept, no longer in a box.</p>}
      {(pendingDel ?? []).length > 0 && (
        <section className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-medium">{isSuperAdmin(me) ? 'Waiting for your approval to delete' : 'Waiting for the super admin to approve deleting'}:</p>
          <ul className="mt-1 space-y-0.5">{(pendingDel ?? []).map((d: any) => (
            <li key={d.id}><Link href={`/shipments/${d.shipment_id}`} className="underline">{d.box_label}</Link>: “{d.reason}” · asked by {d.requested_by_name ?? 'someone'}</li>
          ))}</ul>
        </section>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        {['all', 'in_transit', 'received_partial', 'received', 'closed', 'lost', 'cancelled'].map((s) => (
          <Link key={s} href={`/shipments?${new URLSearchParams({ ...(sp as Record<string, string>), status: s })}`}
            className={`rounded-full border px-3 py-1 ${status === s ? 'border-indigo-600 text-indigo-600' : 'border-slate-300 dark:border-slate-700'}`}>
            {s === 'all' ? 'All' : STATUS_LABEL[s]}
          </Link>
        ))}
      </div>
      <Filters periods={periods} companies={companies} values={sp} search extra={<input type="hidden" name="status" value={status} />} />
      {error && <p className="text-red-600">{error.message}</p>}
      <p className="text-xs text-slate-500">Newest purchases first (by when the purchase was entered).</p>
      <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {byPurchaseNewestFirst((shipments ?? []) as any[]).map((s: any) => {
          const units = s.purchase_lines.reduce((t: number, l: any) => t + l.qty, 0);
          const missing = s.purchase_lines.reduce((t: number, l: any) => t + l.short_qty + l.defective_qty, 0);
          const since = s.created_on ?? s.created_at?.slice(0, 10);
          const days = since ? Math.floor((today - new Date(since).getTime()) / 86400000) : null;
          return (
            <li key={s.id}><Link href={`/shipments/${s.id}`} className="card block hover:border-indigo-400">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{s.amazon_shipment_id ?? (s.box_no ? `Box ${s.box_no}` : s.tracking_no ?? `Shipment #${s.id}`)}</div>
                  <div className="truncate text-xs text-slate-500">{s.company_code} · {s.channel ?? ''} · {s.tracking_no ?? 'no tracking'}</div>
                </div>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                  {/* SHP-15 AC3: the carrier's live status */}
                  <TrackingChip t={(Array.isArray(s.tracking) ? s.tracking[0] : s.tracking) ?? null} boxStatus={s.status} />
                  <AmazonChip v={amazonBoxView(s, (Array.isArray(s.amazon) ? s.amazon[0] : s.amazon) ?? null)} />
                  {waiting.has(s.id) && <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-200">Deletion requested</span>}
                </span>
              </div>
              {/* SHP-16 AC2: when the purchase was entered, clearly shown */}
              <div className="mt-2 inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
                Purchased {purchasedLabel(purchasedAt(s))}</div>
              <div className="mt-2 flex justify-between text-xs text-slate-500">
                <span>{s.purchase_lines.length} products · {units} units{missing ? ` · ${missing} short/defective` : ''}</span>
                <span>{s.created_on ? `sent ${dateLabel(s.created_on)}` : monthLabel(s.period_month)}{s.status === 'in_transit' && days != null ? ` · ${days} days` : s.received_on ? ` · received ${dateLabel(s.received_on)}` : ''}</span>
              </div>
              {/* SUP-01 / SUP-03: the box weight and the courier's own invoice */}
              <div className="mt-1 flex justify-between text-xs">
                <span className={s.weight_kg ? 'text-slate-500' : 'text-amber-700 dark:text-amber-400'}>{s.weight_kg ? `${Number(s.weight_kg)} kg` : 'Weight not entered'}</span>
                <span className={s.bills?.length ? 'text-slate-500' : 'text-amber-700 dark:text-amber-400'}>
                  Courier invoice: {s.bills?.length ? s.bills.map((b: any) => b.courier_invoices?.invoice_no).filter(Boolean).join(', ') : 'not uploaded'}
                </span>
              </div>
            </Link></li>
          );
        })}
      </ul>
      {shipments?.length === 0 && <p className="text-sm text-slate-500">No shipments.</p>}
    </div>
  );
}
