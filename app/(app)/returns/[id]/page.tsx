import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { platformClaim, receivedText, refundTypeLabel, statusLabel, trackingUrl } from '@/lib/returns';
import { UK_TZ } from '@/lib/tz';
import { returnLists } from '../data';
import { ActionForm, ReceiveForm, RefurbishedForm, ReturnForm, SentForm } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Return' };

const STATE: Record<string, string> = { pending: 'No action yet', done: 'Actioned', refurbishing: 'Refurbishing', refurbished: 'Refurbished (in stock)', to_fba: 'To send to FBA', sent_fba: 'Sent to FBA' };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: UK_TZ });

/** RET-01..RET-05: one return or removal: details and Track link; receive it (RET-02); an action for each part (RET-03);
 *  its losses and cases (RET-05); and its change history (admins). */
export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const me = await getProfile();
  const staff = isStaff(me);
  const [{ companies }, lists, supabase] = await Promise.all([referenceData(), returnLists(), createClient()]);
  const [{ data: r }, { data: parts }, { data: cases }, { data: losses }, { data: history }] = await Promise.all([
    supabase.from('v_returns').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_return_parts').select('*').eq('return_id', id).order('id'),
    supabase.from('v_cases').select('id, rule_label, title, status, assigned_name, due_on').eq('entity_type', 'returns').eq('entity_id', id).order('id'),
    supabase.from('losses').select('id, qty, reason, net_loss_gbp, occurred_on').eq('return_id', id).order('id'),
    isAdmin(me) ? supabase.from('v_audit_log').select('id, changed_at, action, old_data, new_data, changed_by_name').eq('table_name', 'returns').eq('row_key', String(id)).order('id', { ascending: false }).limit(50) : { data: [] },
  ]);
  if (!r) notFound();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const removal = r.kind === 'removal';
  const url = trackingUrl(r.carrier, r.tracking_no, lists.of('carrier', false).find((c) => c.code === r.carrier)?.track_url);
  const ps = (parts ?? []) as any[];
  const anyActioned = ps.some((p) => p.action);

  return (
    <div className="space-y-4">
      <Link href={removal ? '/returns?tab=removals' : '/returns'} className="text-sm text-slate-500 hover:underline">← Returns</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs text-slate-500">{removal ? 'Amazon removal' : `${r.platform_label} customer return`} · {r.company_name}</div>
          <h1 className="text-xl font-semibold">{removal ? `Removal ${r.removal_order_id ?? `#${r.id}`}` : r.product_name ?? 'Return'}</h1>
          {r.product_id == null ? <p className="text-sm text-amber-600">Product not in catalogue: {r.product_text ?? r.fnsku ?? r.asin}. An admin adds it on Products, then save this return again to match it.</p>
            : <p className="text-sm text-slate-500">{r.product_name} · matched by {r.matched_by === 'chosen' ? 'choice' : r.matched_by === 'name' ? 'name' : String(r.matched_by ?? '').toUpperCase()}</p>}
        </div>
        <span className="rounded bg-slate-100 px-2 py-1 text-sm dark:bg-slate-800">{statusLabel(r.status)}</span>
      </div>

      <div className="card grid gap-3 text-sm sm:grid-cols-4">
        <div><div className="text-slate-500">{removal ? 'Removal quantity' : 'Quantity'}</div><div className="font-medium">{r.qty}{removal && r.dispatched_qty != null && <span className="text-slate-500"> · {r.dispatched_qty} dispatched</span>}</div></div>
        <div><div className="text-slate-500">Tracking</div><div className="font-medium">{r.tracking_no ?? '—'} {r.carrier_label && <span className="font-normal text-slate-500">{r.carrier_label}</span>}</div>
          <div className="text-xs text-slate-500">{r.tracking_date ? `sent ${dateLabel(r.tracking_date)}` : ''} {url && <a href={url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">Track</a>}</div></div>
        <div><div className="text-slate-500">{removal ? 'Removal date' : 'Reason'}</div><div className="font-medium">{removal ? dateLabel(r.removal_date) : r.return_reason ?? '—'}</div></div>
        <div><div className="text-slate-500">Received</div><div className={`font-medium ${r.short_qty > 0 ? 'text-red-600' : ''}`}>{receivedText(r)}</div>
          {r.received_qty != null && <div className="text-xs text-slate-500">{dateLabel(r.received_on)} by {r.received_by_display ?? '—'}</div>}</div>
        {removal ? <div><div className="text-slate-500">FNSKU · ASIN</div><div>{r.fnsku ?? '—'} · {r.asin ?? '—'}</div></div>
          : <div><div className="text-slate-500">Buyer · order</div><div>{r.buyer ?? '—'} · {r.order_ref ?? '—'}</div>
            {(r.refund_type || r.refund_gbp != null) && <div className="text-xs">Refunded{r.refund_gbp != null && ` £${Number(r.refund_gbp).toFixed(2)}`}: {refundTypeLabel(r.refund_type)}{r.refund_on && `, ${dateLabel(r.refund_on)}`}</div>}
            {r.return_postage_gbp != null && <div className="text-xs">Return postage £{Number(r.return_postage_gbp).toFixed(2)}</div>}
            <div className="text-xs text-slate-500">Claims go through: {platformClaim(r.platform)}</div></div>}
        {removal && r.removal_line_id && <div className="sm:col-span-3 text-xs">Parcel of <RemovalLink lineId={r.removal_line_id} /></div>}
        {r.import_ref && <div className="sm:col-span-3 text-xs text-slate-500">Imported: {r.import_ref}</div>}
        {r.notes && <div className="sm:col-span-4 text-slate-600 dark:text-slate-300">{r.notes}</div>}
      </div>

      {staff && !anyActioned && r.status !== 'not_received' && (
        <div className="card space-y-2">
          <h2 className="font-medium">{r.received_qty == null ? 'Receive at 2 Copperfield Crescent' : 'Correct the receipt'}</h2>
          <ReceiveForm id={r.id} today={today} expected={r.expected_qty} conditions={lists.opts('condition')}
            current={{ received_on: r.received_on, received_qty: r.received_qty, parts: ps.map((p) => ({ condition: p.condition, qty: p.qty })) }} />
        </div>
      )}

      {ps.length > 0 && (
        <div className="card space-y-3">
          <h2 className="font-medium">What to do with each item</h2>
          {ps.map((p) => (
            <div key={p.id} className="space-y-2 border-b border-slate-100 pb-3 last:border-0 dark:border-slate-800">
              <div className="text-sm"><span className="font-medium">{p.qty} × {p.condition_label}</span> · <span className="text-slate-500">{STATE[p.state] ?? p.state}</span></div>
              {p.action ? (
                <div className="text-sm text-slate-600 dark:text-slate-300">{p.action_label}, {dateLabel(p.action_on)} by {p.action_by_name ?? '—'}{p.action_remark && <> · “{p.action_remark}”</>}
                  {p.fba_shipment_ref && <> · sent in {p.fba_shipment_ref} on {dateLabel(p.fba_sent_on)}</>}</div>
              ) : staff ? <ActionForm part={p.id} returnId={r.id} today={today} actions={lists.opts('action')} lossReasons={lists.opts('loss_reason')} />
                : <div className="text-sm text-slate-500">No action yet.</div>}
              {staff && p.state === 'refurbishing' && <RefurbishedForm part={p.id} returnId={r.id} today={today} />}
              {staff && p.state === 'to_fba' && <SentForm part={p.id} returnId={r.id} today={today} />}
            </div>
          ))}
        </div>
      )}

      {(!!cases?.length || !!losses?.length) && (
        <div className="card space-y-2 text-sm">
          {(cases ?? []).map((c: any) => <div key={c.id}><Link href={`/cases/${c.id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{c.rule_label}: {c.title}</Link> <span className="text-slate-500">· {c.status === 'resolved' ? 'resolved' : `${c.assigned_name ?? '—'}, due ${dateLabel(c.due_on)}`}</span></div>)}
          {(losses ?? []).map((l: any) => <div key={l.id}><Link href={`/losses/${l.id}`} className="text-red-600 hover:underline">Loss: {l.qty} units, {lists.label('loss_reason', l.reason)}, £{Number(l.net_loss_gbp).toFixed(2)}</Link> <span className="text-slate-500">· {dateLabel(l.occurred_on)}</span></div>)}
        </div>
      )}

      {staff && (
        <details className="card">
          <summary className="cursor-pointer font-medium">Correct the details</summary>
          <div className="mt-3">
            <ReturnForm draft={{ ...r, kind: r.kind }} companies={companies.map((c) => ({ value: c.code, label: c.name }))} platforms={lists.opts('platform')}
              carriers={lists.opts('carrier')} reasons={lists.of('return_reason').map((x) => x.label)} />
          </div>
        </details>
      )}

      {isAdmin(me) && !!history?.length && (
        <div className="card">
          <h2 className="mb-2 font-medium">Change history</h2>
          <ul className="space-y-1 text-sm">
            {(history ?? []).map((h: any) => {
              const changed = h.action === 'UPDATE' ? Object.keys(h.new_data ?? {}).filter((k) => k !== 'updated_at' && JSON.stringify(h.new_data[k]) !== JSON.stringify(h.old_data?.[k])) : [];
              return <li key={h.id}><span className="text-slate-500">{when(h.changed_at)}</span> · {h.changed_by_name ?? 'System'} · {h.action === 'INSERT' ? 'Added' : h.action === 'DELETE' ? 'Removed'
                : changed.map((k) => `${k.replace(/_/g, ' ')}: ${h.old_data?.[k] ?? '—'} → ${h.new_data?.[k] ?? '—'}`).join('; ') || 'Saved'}</li>;
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** RET-06: a parcel links back to its removal order. */
async function RemovalLink({ lineId }: { lineId: number }) {
  const supabase = await createClient();
  const { data } = await supabase.from('v_removal_lines').select('order_id, removal_order_id').eq('id', lineId).maybeSingle();
  return data ? <Link href={`/returns/removals/${data.order_id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">removal order {data.removal_order_id}</Link> : null;
}
