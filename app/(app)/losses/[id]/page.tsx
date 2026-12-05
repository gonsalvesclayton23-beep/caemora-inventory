import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { dateLabel } from '@/lib/format';
import { gbp } from '@/lib/margin';
import { UK_TZ } from '@/lib/tz';
import { LossForm } from '../LossForm';
import { ReimbursementForm } from '../ReimbursementForm';
import { returnLists } from '../../returns/data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Loss' };

const str = (v: unknown) => (v == null ? '' : String(Number(v)));
const inr = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SOURCE: Record<string, string> = { shipment_shortage: 'Shipment shortage', customer_return: 'Customer return', amazon_removal: 'Amazon removal', disposal: 'Disposal', manual: 'Entered by hand (manual)' };

/** LOS-05/LOS-06: one loss: where it came from (opens it), its value (£, and ₹ when the cost was in ₹), its reimbursements
 *  and the net loss, with the units still open; corrected here (admins and the India team). */
export default async function LossPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const me = await getProfile();
  const supabase = await createClient();
  const [{ companies }, { data: products }, { data: l }, { data: reimb }, lists] = await Promise.all([
    referenceData(), supabase.from('products').select('id, name').eq('active', true).order('name').limit(10000),
    supabase.from('v_losses').select('*').eq('id', id).maybeSingle(),
    supabase.from('v_loss_reimbursements').select('*').eq('loss_id', id).order('paid_on'),
    returnLists(),
  ]);
  if (!l) notFound();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  return (
    <div className="space-y-4">
      <Link href={`/losses?month=${l.month}`} className="text-sm text-slate-500 hover:underline">← Refunds &amp; losses</Link>
      <h1 className="text-2xl font-semibold">Loss: {l.product_name}</h1>
      <p className="text-sm text-slate-500">Recorded by {l.recorded_by_name ?? '—'} on {new Date(l.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })}. Every change is kept in the Audit log.</p>

      <div className="card grid gap-3 text-sm sm:grid-cols-4">
        <div><div className="text-slate-500">Reason · source</div><div className="font-medium">{l.reason_label}</div><div className="text-xs text-slate-500">{SOURCE[l.source] ?? l.source}</div>
          {l.source_link && <Link href={l.source_link} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">Open {l.source_label ?? 'the source'} →</Link>}</div>
        <div><div className="text-slate-500">Gross</div><div className="text-lg font-semibold tabular-nums">{gbp(Number(l.gross_gbp))}</div>
          {l.goods_inr != null && <div className="text-xs text-slate-500">goods {inr(Number(l.goods_inr))}</div>}
          {l.value_missing && <div className="text-xs font-medium text-amber-600">Value needed: no landed cost. Enter the cost per unit below.</div>}
          {l.value_by_hand && <div className="text-xs text-amber-600">Entered by hand</div>}</div>
        <div><div className="text-slate-500">Reimbursed</div><div className="text-lg font-semibold tabular-nums text-emerald-600">{gbp(Number(l.reimbursed_gbp))}</div>
          {Number(l.reimbursed_inr) > 0 && <div className="text-xs">{inr(Number(l.reimbursed_inr))}</div>}
          <div className="text-xs text-slate-500">{l.units_reimbursed} of {l.qty} units covered · {l.units_open} still open</div></div>
        <div><div className="text-slate-500">Net loss</div><div className="text-lg font-semibold tabular-nums text-red-600 dark:text-red-400">{gbp(Number(l.net_gbp))}</div>
          {l.net_inr != null && <div className="text-xs">{inr(Number(l.net_inr))}</div>}</div>
      </div>

      <div className="card space-y-2">
        <h2 className="font-medium">Reimbursements</h2>
        <table className="table">
          <thead><tr><th>Date</th><th className="num">Amount</th><th className="num">Units</th><th>Reference</th><th>Recorded by</th></tr></thead>
          <tbody>
            {(reimb ?? []).map((r: any) => (
              <tr key={r.id}><td>{dateLabel(r.paid_on)}</td><td className="num">{r.currency === 'INR' ? inr(Number(r.amount)) : gbp(Number(r.amount))}</td>
                <td className="num">{r.units ?? '—'}</td><td className="text-xs">{r.reference ?? ''}</td><td className="text-xs">{r.recorded_by_name ?? '—'}</td></tr>
            ))}
            {Number(l.recovered_gbp) > 0 && <tr><td colSpan={2} className="text-xs">Recovered (recorded before 5 Dec 2026)</td><td className="num" colSpan={3}>{gbp(Number(l.recovered_gbp))}</td></tr>}
            {!reimb?.length && !(Number(l.recovered_gbp) > 0) && <tr><td colSpan={5} className="text-slate-500">Nothing paid back yet.</td></tr>}
          </tbody>
        </table>
        {isStaff(me) && <ReimbursementForm loss={l.id} today={today} openUnits={l.units_open} />}
      </div>

      <LossForm lossId={l.id} canEdit={isStaff(me)} canDelete={isAdmin(me)} products={(products ?? []) as any[]} companies={companies} reasons={lists.opts('loss_reason')}
        initial={{
          occurred_on: l.occurred_on, reason: l.reason, company_code: l.company_code, platform: l.platform ?? '', shipment_id: l.shipment_id,
          shipment_label: l.shipment_id ? (l.amazon_shipment_id ?? (l.box_no ? `Box ${l.box_no}` : `#${l.shipment_id}`)) : null,
          rows: [{ id: l.id, product_id: l.product_id, product_name: l.product_name, qty: String(l.qty), unit_cost_gbp: Number(l.unit_cost_gbp).toFixed(2),
            refund_gbp: str(l.refund_gbp), recovered_gbp: str(l.recovered_gbp), reference: l.reference ?? '', notes: l.notes ?? '',
            offered: l.value_by_hand || l.value_missing ? null : Number(l.unit_cost_gbp).toFixed(2), value_by_hand: l.value_by_hand }],
        }} />
    </div>
  );
}
