import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { receivedText, removalStatusLabel, removalTypeLabel, statusLabel, trackingUrl } from '@/lib/returns';
import { UK_TZ } from '@/lib/tz';
import { returnLists } from '../../data';
import { RemovalOrderForm, ShipmentForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Removal order' };

/** RET-06: one removal order: its products (requested, cancelled, disposed, shipped, received, left to ship), its parcels
 *  (each received and actioned on its own page), its cases and losses. */
export default async function RemovalOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const me = await getProfile();
  const staff = isStaff(me);
  const [{ companies }, lists, supabase] = await Promise.all([referenceData(), returnLists(), createClient()]);
  const [{ data: o }, { data: lines }, { data: cases }] = await Promise.all([
    supabase.from('v_removal_orders').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_removal_lines').select('*').eq('order_id', id).order('id'),
    supabase.from('v_cases').select('id, rule_label, title, status, assigned_name, due_on').eq('entity_type', 'removal_orders').eq('entity_id', id),
  ]);
  if (!o) notFound();
  const ls = (lines ?? []) as any[];
  const lineIds = ls.map((l) => l.id);
  const { data: rows } = lineIds.length ? await supabase.from('v_returns').select('*').in('removal_line_id', lineIds).order('tracking_date').order('id') : { data: [] };
  const byTracking = new Map<string, any[]>();
  for (const r of (rows ?? []) as any[]) { const k = r.tracking_no ?? `#${r.id}`; (byTracking.get(k) ?? byTracking.set(k, []).get(k)!).push(r); }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const tracks = new Map(lists.of('carrier', false).map((c) => [c.code, c.track_url]));

  return (
    <div className="space-y-4">
      <Link href="/returns?tab=removals" className="text-sm text-slate-500 hover:underline">← Amazon removals</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs text-slate-500">{removalTypeLabel(o.order_type)} · {o.company_name}{o.requested_on && ` · requested ${dateLabel(o.requested_on)}`}</div>
          <h1 className="text-xl font-semibold">Removal {o.removal_order_id}</h1>
        </div>
        <span className="rounded bg-slate-100 px-2 py-1 text-sm dark:bg-slate-800">{removalStatusLabel(o.status)}</span>
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Product</th><th>Amazon&apos;s marking</th><th className="num">Requested</th><th className="num">Cancelled</th><th className="num">Disposed</th>
            <th className="num">Shipped</th><th className="num">Received</th><th className="num">Left to ship</th></tr></thead>
          <tbody>{ls.map((l) => (
            <tr key={l.id}>
              <td><span className="tabular-nums text-xs text-slate-500">{l.cae_code}</span> {l.product_name ?? '—'}{l.product_id == null && <div className="text-xs text-amber-600">Product not in catalogue</div>}
                <div className="text-xs text-slate-500">{[l.fnsku, l.asin].filter(Boolean).join(' · ')}</div></td>
              <td className="text-xs">{l.disposition === 'sellable' ? 'Sellable' : l.disposition === 'unsellable' ? 'Unsellable' : '—'}</td>
              <td className="num">{l.requested_qty}</td><td className="num">{l.cancelled_qty || '—'}</td>
              <td className="num">{l.disposed_qty ? <>{l.disposed_qty}{l.loss_id && <div><Link href={`/losses/${l.loss_id}`} className="text-xs text-red-600 hover:underline">loss</Link></div>}</> : '—'}</td>
              <td className="num">{l.shipped_qty}{l.parcels > 1 && <div className="text-xs text-slate-500">{l.parcels} parcels</div>}</td>
              <td className="num">{l.received_qty ?? '—'}</td><td className={`num ${l.outstanding_qty ? 'font-medium' : ''}`}>{l.outstanding_qty}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      {o.order_type === 'return' && (
        <div className="card space-y-3">
          <h2 className="font-medium">Parcels</h2>
          {[...byTracking.entries()].map(([trk, rs]) => {
            const url = trackingUrl(rs[0].carrier, rs[0].tracking_no, tracks.get(rs[0].carrier));
            return (
              <div key={trk} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                <div className="flex flex-wrap items-baseline gap-2"><span className="font-medium">{trk}</span><span className="text-slate-500">{rs[0].carrier_label ?? ''} · shipped {dateLabel(rs[0].tracking_date)}</span>
                  {url && <a href={url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">Track</a>}</div>
                <ul className="mt-1 space-y-0.5">{rs.map((r) => (
                  <li key={r.id}><Link href={`/returns/${r.id}`} className="hover:underline">{r.qty} × {r.product_name}</Link> · <span className={r.short_qty > 0 ? 'text-red-600' : 'text-slate-500'}>{r.received_qty == null ? statusLabel(r.status) : receivedText(r)}</span></li>
                ))}</ul>
              </div>
            );
          })}
          {!byTracking.size && <p className="text-sm text-slate-500">Nothing shipped yet.</p>}
          {staff && ls.some((l) => l.outstanding_qty > 0) && (
            <details className="rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-700"><summary className="cursor-pointer text-sm font-medium">Add a parcel Amazon has shipped</summary>
              <div className="mt-2"><ShipmentForm order={o.id} today={today} carriers={lists.opts('carrier')} lines={ls.map((l) => ({ id: l.id, name: l.product_name ?? '—', left: l.outstanding_qty }))} /></div>
            </details>
          )}
        </div>
      )}

      {!!cases?.length && (
        <div className="card space-y-1 text-sm">{(cases ?? []).map((c: any) => <div key={c.id}><Link href={`/cases/${c.id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{c.rule_label}: {c.title}</Link> <span className="text-slate-500">· {c.status === 'resolved' ? 'resolved' : `${c.assigned_name ?? '—'}, due ${dateLabel(c.due_on)}`}</span></div>)}</div>
      )}

      {staff && (
        <details className="card"><summary className="cursor-pointer font-medium">Correct the order or its products (e.g. units Amazon cancelled)</summary>
          <div className="mt-3">
            <RemovalOrderForm canEdit companies={companies.map((c) => ({ value: c.code, label: c.name }))} lossReasons={lists.opts('loss_reason')}
              initial={{ id: o.id, company: o.company_code, removal_order_id: o.removal_order_id, order_type: o.order_type, requested_on: o.requested_on ?? '', notes: o.notes ?? '',
                lines: ls.map((l) => ({ id: l.id, product_id: l.product_id, product: l.product_id ? { id: l.product_id, name: l.product_name, cae_code: l.cae_code } : null,
                  fnsku: l.fnsku ?? '', asin: l.asin ?? '', requested: String(l.requested_qty), cancelled: l.cancelled_qty ? String(l.cancelled_qty) : '', disposed: l.disposed_qty ? String(l.disposed_qty) : '',
                  disposition: l.disposition ?? '', loss_reason: l.loss_reason ?? '', liquidation_gbp: l.liquidation_gbp == null ? '' : String(l.liquidation_gbp) })) }} />
          </div>
        </details>
      )}
    </div>
  );
}
