import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { cur } from '@/lib/payments';
import { choiceBoxes, type ChangePortion } from '@/lib/paymentChange';
import { ChangePaymentForm } from './ChangePaymentForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Change payment' };

/** PAY-10: change a payment and the boxes it pays (admins), e.g. one Wise transfer that paid three boxes but was recorded
 *  against one box with that box's amount. */
export default async function ChangePaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isFinite(id)) notFound();
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/reconciliation');
  const supabase = await createClient();
  const { data: p } = await supabase.from('payments')
    .select('id, vendor_id, company_code, currency, amount, amount_gbp, paid_on, method, reference, notes, period_month, vendors(name)').eq('id', id).maybeSingle();
  if (!p) notFound();
  const [{ data: portions }, { data: mine }, { data: methods }, { data: period }] = await Promise.all([
    supabase.from('v_payable_portions').select('line_id, shipment_id, box_label, box_sent_on, invoice_date, period_month, product_name, value, paid')
      .eq('vendor_id', p.vendor_id).eq('company_code', p.company_code).eq('currency', p.currency).limit(5000),
    supabase.from('payment_allocations').select('purchase_line_id, shipment_id, amount').eq('payment_id', id),
    supabase.from('payment_methods').select('name, active').order('sort_order').order('name'),
    supabase.from('periods').select('status').eq('month', p.period_month).maybeSingle(),
  ]);
  const boxes = choiceBoxes((portions ?? []) as ChangePortion[],
    (mine ?? []).map((a: any) => ({ line_id: a.purchase_line_id, shipment_id: a.shipment_id, amount: Number(a.amount) })));
  const names = (methods ?? []).filter((m: any) => m.active || m.name === p.method).map((m: any) => m.name as string);
  if (p.method && !names.includes(p.method)) names.push(p.method);
  const back = `/reconciliation?month=${p.period_month}&vendor=${p.vendor_id}&company=${p.company_code}`;

  return (
    <div className="space-y-4">
      <div>
        <Link href={back} className="text-sm text-slate-500 hover:underline">← Reconciliation</Link>
        <h1 className="text-2xl font-semibold">Change payment</h1>
        <p className="text-sm text-slate-500">{(p as any).vendors?.name} · {p.company_code} · {cur(Number(p.amount), p.currency)} paid {dateLabel(p.paid_on)}{p.method ? ` · ${p.method}` : ''}{p.reference ? ` · ref ${p.reference}` : ''}</p>
      </div>
      <p className="text-sm">Correct the amount and details, and tick every box this one payment paid (e.g. one Wise transfer for three boxes). The payment is matched to the ticked boxes again, oldest first; anything over stays &quot;not matched&quot;. Every change is kept in the Audit log.</p>
      <ChangePaymentForm id={p.id} currency={p.currency} boxes={boxes} methods={names} settled={period?.status === 'settled'} back={back}
        initial={{ amount: String(Number(p.amount)), amountGbp: p.amount_gbp != null ? String(Number(p.amount_gbp)) : '', paidOn: p.paid_on ?? '',
          method: p.method ?? '', reference: p.reference ?? '', notes: p.notes ?? '' }}
        initialTicked={boxes.filter((b) => b.byThis > 0.005).map((b) => b.key)} />
    </div>
  );
}
