import Link from 'next/link';
import { redirect } from 'next/navigation';
import { canViewMoney, getProfile, isAdmin } from '@/lib/auth';
import { byCompanyOrder, referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, monthLabel } from '@/lib/format';
import { paymentBalances } from '@/lib/reconciliation';
import { confirmPayment, settleMonth } from './actions';
import { CreditNoteForm, PaymentForm, ReopenForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reconciliation' };

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getProfile();
  if (!canViewMoney(me)) redirect('/');
  const sp = await searchParams;
  const { companies, vendors, periods } = await referenceData();
  const month = sp.month ?? periods[0]?.month;
  const vendor = vendors.find((v) => String(v.id) === sp.vendor) ?? vendors.find((v) => v.name === 'Peace Enterprises') ?? vendors[0];
  const period = periods.find((p) => p.month === month);
  // REC-08: one company, or all of them
  const company = companies.find((c) => c.code === sp.company)?.code ?? '';
  const supabase = await createClient();
  const forCompany = <T,>(q: T): T => (company ? (q as any).eq('company_code', company) : q);

  const [{ data: rows }, { data: total }, { data: payments }, { data: credits }, { data: methods }] = await Promise.all([
    forCompany(supabase.from('v_reconciliation').select('*').eq('vendor_id', vendor.id).eq('period_month', month)).order('company_code'),
    supabase.from('v_vendor_balance').select('*').eq('vendor_id', vendor.id).eq('period_month', month),
    forCompany(supabase.from('payments').select('id, company_code, kind, amount, currency, amount_gbp, fx_rate, paid_on, method, paid_from, paid_from_company, reference, confirmed, notes')
      .eq('vendor_id', vendor.id).eq('period_month', month)).order('paid_on', { nullsFirst: false }).order('id'),
    // a credit note for all companies still belongs to one company's view of the supplier
    (company ? supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month').or(`company_code.eq.${company},company_code.is.null`)
             : supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month'))
      .eq('vendor_id', vendor.id).eq('period_month', month).order('id'),
    // PAY-06: "Paid with" comes from this list
    supabase.from('payment_methods').select('name').eq('active', true).order('sort_order').order('name'),
  ]);
  // PAY-05 AC4: what each payment paid for (boxes, or products not yet boxed)
  const payIds = (payments ?? []).map((p: any) => p.id);
  const { data: paidFor } = payIds.length ? await supabase.from('v_payment_paid_for').select('payment_id, paid_for, linked').in('payment_id', payIds) : { data: [] as any[] };
  const forOf = new Map((paidFor ?? []).map((x: any) => [x.payment_id, x]));
  // REC-09: what was due before and after each payment (per company, in date order)
  const dueAround = paymentBalances((rows ?? []) as any[], (payments ?? []) as any[]);

  // REC-08 AC2: the boxes sent this month (for the company, or all) with this supplier's goods in them, and whether they are paid
  let sq = supabase.from('shipments').select('id, box_no, amazon_shipment_id, company_code, created_on, status').eq('period_month', month!);
  if (company) sq = sq.eq('company_code', company);
  const { data: sent } = await sq.order('created_on', { nullsFirst: false }).order('id').limit(500);
  const sentIds = (sent ?? []).map((b: any) => b.id);
  const { data: sentPay } = sentIds.length
    ? await supabase.from('v_box_payments').select('shipment_id, company_code, currency, units, goods, courier, value, paid, left_to_pay, pay_status').eq('vendor_id', vendor.id).in('shipment_id', sentIds)
    : { data: [] as any[] };
  const boxOf = new Map((sent ?? []).map((b: any) => [b.id, b]));
  const boxes = (sentPay ?? []).map((x: any) => ({ ...x, box: boxOf.get(x.shipment_id) }))
    .sort((a: any, b: any) => String(a.box?.created_on ?? '9').localeCompare(String(b.box?.created_on ?? '9')) || a.shipment_id - b.shipment_id);
  const boxCount = new Set(boxes.map((b: any) => b.shipment_id)).size;
  const boxTotals = new Map<string, { units: number; goods: number; courier: number; value: number; paid: number; left: number }>();
  for (const b of boxes) {
    const t = boxTotals.get(b.currency) ?? { units: 0, goods: 0, courier: 0, value: 0, paid: 0, left: 0 };
    t.units += Number(b.units); t.goods += Number(b.goods); t.courier += Number(b.courier); t.value += Number(b.value); t.paid += Number(b.paid); t.left += Number(b.left_to_pay);
    boxTotals.set(b.currency, t);
  }
  const boxLabel = (b: any) => (b ? (b.amazon_shipment_id ? `${b.amazon_shipment_id}${b.box_no ? ` box ${b.box_no}` : ''}` : b.box_no ? `Box ${b.box_no}` : `Box #${b.id}`) : '?');
  const companyName = companies.find((c) => c.code === company)?.name;

  const Row = ({ r, label, bold }: { r: any; label: string; bold?: boolean }) => (
    <tr className={bold ? 'font-semibold' : ''}>
      <td>{label}</td>
      <td className="num">{money(r.opening_balance, r.currency)}</td>
      <td className="num">{money(r.purchases, r.currency)}</td>
      <td className="num">{Number(r.credit_notes) ? `−${money(r.credit_notes, r.currency)}` : ''}</td>
      <td className="num">{Number(r.payments) ? `−${money(r.payments, r.currency)}` : ''}</td>
      <td className="num text-amber-600">{Number(r.unconfirmed_payments) ? money(r.unconfirmed_payments, r.currency) : ''}</td>
      <td className={`num ${Number(r.closing_balance) < 0 ? 'text-emerald-600' : ''}`}>{money(r.closing_balance, r.currency)}</td>
    </tr>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Reconciliation</h1>
        {/* PAY-02: pay a supplier against its invoices */}
        {isAdmin(me) && <Link href="/reconciliation/pay" className="btn">Pay supplier</Link>}
        {isAdmin(me) && period && (period.status === 'open'
          ? <form action={settleMonth}><input type="hidden" name="month" value={month} /><button className="btn">Settle {monthLabel(month!)}</button></form>
          : <ReopenForm month={month!} />)}
      </div>

      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">Month</span>
          <select name="month" defaultValue={month} className="input w-44">
            {periods.map((p) => <option key={p.month} value={p.month}>{monthLabel(p.month)}{p.status === 'settled' ? ' ✓ settled' : ''}</option>)}
          </select>
        </label>
        <label><span className="label">Supplier</span>
          <select name="vendor" defaultValue={vendor.id} className="input w-64">
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        {/* REC-08 AC1: one company's view, e.g. just Caemora */}
        <label><span className="label">Company</span>
          <select name="company" defaultValue={company} className="input w-48">
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <button className="btn">Show</button>
      </form>

      <section className="card overflow-x-auto">
        <h2 className="mb-1 font-medium">{vendor.name}{companyName && ` · ${companyName}`} · {month && monthLabel(month)} {period?.status === 'settled' && <span className="text-sm font-normal text-emerald-600">✓ settled</span>}</h2>
        <p className="mb-2 text-xs text-slate-500">Closing = opening + purchases − credit notes − payments. Negative = paid in advance.</p>
        <table className="table">
          <thead><tr><th>Company</th><th className="num">Opening</th><th className="num">Purchases</th><th className="num">Credit notes</th><th className="num">Paid</th><th className="num">Unconfirmed</th><th className="num">Closing due</th></tr></thead>
          <tbody>
            {[...(rows ?? [])].sort((a: any, b: any) => byCompanyOrder(companies)(a.company_code ?? 'zz', b.company_code ?? 'zz')).map((r: any) => <Row key={`${r.company_code}${r.currency}`} r={r} label={r.company_code ?? 'All companies (credit notes)'} />)}
            {!company && (total ?? []).map((t: any) => <Row key={t.currency} r={t} label={`Total ${t.currency === 'INR' ? '₹' : '£'}`} bold />)}
          </tbody>
        </table>
        {!rows?.length && <p className="text-sm text-slate-500">Nothing with this supplier{companyName ? ` and ${companyName}` : ''} this month.</p>}
        {company && <p className="mt-1 text-xs text-slate-500">One company only. Credit notes for all companies count on the supplier&apos;s total (choose All companies to see it).</p>}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Payments</h2>
        <table className="table">
          <thead><tr><th>Date</th><th>For</th><th>From account</th><th>Kind</th><th className="num">Due before</th><th className="num">Amount</th><th className="num">Due after</th><th className="num">£</th><th className="num">Rate</th><th>Paid with · ref.</th><th>Paid for</th><th></th></tr></thead>
          <tbody>
            {(payments ?? []).map((p: any) => {
              const onBehalf = p.paid_from_company !== p.company_code;
              return (
                <tr key={p.id} className={p.confirmed ? '' : 'text-amber-700 dark:text-amber-400'}>
                  <td className="whitespace-nowrap">{dateLabel(p.paid_on)}</td>
                  <td>{p.company_code}</td>
                  <td>{onBehalf ? <span className="rounded bg-amber-100 px-1.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200">{p.paid_from_company ?? p.paid_from ?? '?'}</span> : 'own'}</td>
                  <td>{p.kind}</td>
                  <td className="num text-slate-500">{money(dueAround.get(p.id)?.before, p.currency)}</td>
                  <td className="num">{money(p.amount, p.currency)}</td>
                  <td className={`num font-medium ${Number(dueAround.get(p.id)?.after) < 0 ? 'text-emerald-600' : ''}`}>{money(dueAround.get(p.id)?.after, p.currency)}{!p.confirmed && <div className="text-xs font-normal">not deducted yet</div>}</td>
                  <td className="num">{money(p.amount_gbp, 'GBP')}</td>
                  <td className="num">{p.fx_rate ?? ''}</td>
                  <td className="text-xs">{[p.method, p.reference].filter(Boolean).join(' · ')}</td>
                  <td className="text-xs">{forOf.get(p.id)?.paid_for ?? <span className="text-slate-500">on account</span>}
                    {forOf.has(p.id) && Number(forOf.get(p.id).linked) < Number(p.amount) - 0.005 && <div className="text-slate-500">{money(Number(p.amount) - Number(forOf.get(p.id).linked), p.currency)} on account</div>}</td>
                  <td>{!p.confirmed && isAdmin(me) && <form action={confirmPayment}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost text-xs">Confirm paid</button></form>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!payments?.length && <p className="text-sm text-slate-500">No payments.</p>}
        <p className="mt-2 text-xs text-slate-500">Highlighted “from account” = paid from an account other than the company’s own. Due before / after: what that company owed the supplier for the month (opening + purchases − credit notes), before and after each payment in date order; after the last one is the closing due. Unconfirmed payments are not deducted.</p>
      </section>

      {/* REC-08 AC2: boxes sent this month for the company, with this supplier's goods + courier and whether they are paid */}
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Boxes sent · {boxCount} box{boxCount === 1 ? '' : 'es'}{companyName ? ` for ${companyName}` : ''} in {month && monthLabel(month)}</h2>
        {boxes.length ? (
          <table className="table">
            <thead><tr><th>Box</th>{!company && <th>Co.</th>}<th>Sent</th><th>Status</th><th className="num">Units</th><th className="num">Goods</th><th className="num">Courier</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Left to pay</th><th /></tr></thead>
            <tbody>{boxes.map((b: any) => (
              <tr key={`${b.shipment_id}-${b.company_code}-${b.currency}`}>
                <td><Link href={`/shipments/${b.shipment_id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{boxLabel(b.box)}</Link></td>
                {!company && <td>{b.company_code}</td>}
                <td className="whitespace-nowrap">{dateLabel(b.box?.created_on)}</td>
                <td className="text-xs">{b.box?.status?.replace('_', ' ')}</td>
                <td className="num">{b.units}</td>
                <td className="num">{money(b.goods, b.currency)}</td>
                <td className="num">{money(b.courier, b.currency)}</td>
                <td className="num font-medium">{money(b.value, b.currency)}</td>
                <td className="num">{Number(b.paid) ? money(b.paid, b.currency) : '—'}</td>
                <td className="num">{money(b.left_to_pay, b.currency)}</td>
                <td><span className={`rounded px-1.5 py-0.5 text-xs ${b.pay_status === 'paid' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : b.pay_status === 'part' ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>{b.pay_status === 'paid' ? 'Paid' : b.pay_status === 'part' ? 'Part paid' : 'Unpaid'}</span></td>
              </tr>
            ))}</tbody>
            <tfoot>{[...boxTotals].map(([c, t]) => (
              <tr key={c} className="font-medium">
                <td colSpan={company ? 3 : 4}>Total</td><td className="num">{t.units}</td><td className="num">{money(t.goods, c as 'INR')}</td><td className="num">{money(t.courier, c as 'INR')}</td>
                <td className="num">{money(t.value, c as 'INR')}</td><td className="num">{money(t.paid, c as 'INR')}</td><td className="num">{money(t.left, c as 'INR')}</td><td />
              </tr>
            ))}</tfoot>
          </table>
        ) : <p className="text-sm text-slate-500">No boxes with {vendor.name}&apos;s goods sent{companyName ? ` for ${companyName}` : ''} this month.</p>}
      </section>

      {!!credits?.length && (
        <section className="card">
          <h2 className="mb-2 font-medium">Credit notes</h2>
          <ul className="space-y-1 text-sm">
            {credits.map((c: any) => <li key={c.id}>{c.company_code ?? 'All companies'} · {money(c.amount, c.currency)} · {c.reason}</li>)}
          </ul>
        </section>
      )}

      {isAdmin(me) && month && (
        <div className="grid gap-4 lg:grid-cols-2">
          <PaymentForm month={month} vendorId={vendor.id} currency={vendor.default_currency} companies={companies} methods={(methods ?? []).map((m: any) => m.name)} />
          <CreditNoteForm month={month} vendorId={vendor.id} currency={vendor.default_currency} companies={companies} periods={periods} />
        </div>
      )}
    </div>
  );
}
