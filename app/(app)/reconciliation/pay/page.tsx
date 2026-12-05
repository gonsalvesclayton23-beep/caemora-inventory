import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, monthLabel } from '@/lib/format';
import { monthStart, UK_TZ } from '@/lib/tz';
import { fxNote, invoiceWarnings, type LineCheck } from '@/lib/payments';
import { purchaseVendors } from '@/lib/suppliers';
import { PayForm, type PayInvoice } from './PayForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pay supplier' };

const KINDS = [
  { key: 'opening', label: 'Opening payment (shipments being sent)' },
  { key: 'closing', label: 'Closing payment (balance at month end)' },
  { key: 'other', label: 'Pay invoices' },
] as const;

/** PAY-01..04: pay a supplier from the UK against the invoices the India team entered, seeing first what changed. */
export default async function PayPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/');
  const sp = await searchParams;
  const { companies, vendors: all } = await referenceData();
  const vendors = purchaseVendors(all);
  const vendor = vendors.find((v) => String(v.id) === sp.vendor) ?? vendors.find((v) => v.name === 'Peace Enterprises') ?? vendors[0];
  const company = companies.find((c) => c.code === sp.company)?.code ?? companies[0]?.code ?? 'CMR';
  // Peace (the Indian partner) is paid with an opening and a closing payment each month; other suppliers per invoice
  const partner = vendor.kind === 'india_partner';
  const kind = (KINDS.some((k) => k.key === sp.kind) ? sp.kind : partner ? 'opening' : 'other') as 'opening' | 'closing' | 'other';
  const m = sp.month ?? '';   // <input type=month> sends YYYY-MM
  const month = /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : /^\d{4}-\d{2}-01$/.test(m) ? m : monthStart(new Date());
  const currency = vendor.default_currency;
  const older = sp.older === '1';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const supabase = await createClient();

  let q = supabase.from('v_supplier_invoices').select('*').eq('vendor_id', vendor.id).eq('company_code', company).eq('currency', currency);
  if (kind !== 'other') q = q.eq('period_month', month);
  if (!older) q = q.eq('before_linking', false);
  const [{ data: invs }, { data: rec }, { data: recent }] = await Promise.all([
    q.order('invoice_date', { ascending: true, nullsFirst: true }).limit(300),
    supabase.from('v_reconciliation').select('opening_balance, purchases, payments, credit_notes, closing_balance')
      .eq('vendor_id', vendor.id).eq('company_code', company).eq('currency', currency).eq('period_month', month).maybeSingle(),
    supabase.from('v_payment_rates').select('*').eq('vendor_id', vendor.id).eq('company_code', company).order('paid_on', { ascending: false }).limit(8),
  ]);
  const list = (invs ?? []).filter((i: any) => kind !== 'other' || Number(i.left_to_pay) > 0);
  const keys = list.map((i: any) => i.invoice_key);
  const { data: checks } = keys.length
    ? await supabase.from('v_invoice_line_checks').select('*').eq('vendor_id', vendor.id).eq('company_code', company).eq('currency', currency).in('invoice_key', keys)
    : { data: [] as any[] };

  const invoices: PayInvoice[] = list.map((i: any) => ({
    key: i.invoice_key, label: i.invoice_no ?? `No invoice no. (${monthLabel(i.period_month)})`, date: i.invoice_date ? dateLabel(i.invoice_date) : null,
    boxes: i.boxes, units: i.units, total: Number(i.total), paid: Number(i.paid), left: Number(i.left_to_pay), status: i.pay_status,
    warnings: invoiceWarnings((checks ?? []).filter((c: any) => c.invoice_key === i.invoice_key) as LineCheck[], currency),
    fx: fxNote({ currency, total: Number(i.total), gbp_at_entry: i.gbp_at_entry, rate_at_entry: i.rate_at_entry, rate_today: i.rate_today, gbp_today: i.gbp_today }),
  }));
  const qs = (patch: Record<string, string>) => `/reconciliation/pay?${new URLSearchParams({ vendor: String(vendor.id), company, kind, month, ...(older ? { older: '1' } : {}), ...patch })}`;
  const rateToday = (invs ?? [])[0]?.rate_today;

  return (
    <div className="space-y-4">
      <Link href="/reconciliation" className="text-sm text-slate-500 hover:underline">← Reconciliation</Link>
      <header>
        <h1 className="text-2xl font-semibold">Pay supplier</h1>
        <p className="text-sm text-slate-500">Pay from the UK against the invoices entered by the India team. Each invoice shows what went <span className="text-red-600">up (red)</span> or <span className="text-emerald-600">down (green)</span> since the last purchase, changes made after it was entered, courier checks and what the exchange rate does to its cost. It only informs you: nothing stops the payment.</p>
      </header>

      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">Supplier</span>
          <select name="vendor" defaultValue={vendor.id} className="input w-64">{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label><span className="label">Company</span>
          <select name="company" defaultValue={company} className="input w-48">{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label><span className="label">Payment</span>
          <select name="kind" defaultValue={kind} className="input w-80">{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
        <label><span className="label">Month</span><input name="month" type="month" defaultValue={month.slice(0, 7)} className="input w-40" /></label>
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" name="older" value="1" defaultChecked={older} /> Older invoices too</label>
        <button className="btn">Show</button>
      </form>
      <p className="text-xs text-slate-500">
        {kind === 'opening' && 'Opening: the invoices for the shipments being sent this month. Tick them and pay.'}
        {kind === 'closing' && 'Closing: what is still owed for the month, from Reconciliation.'}
        {kind === 'other' && 'Every invoice not yet fully paid.'}
        {!older && ' Invoices from before payments were linked to invoices are hidden; tick "Older invoices too" to see them.'}
        {rateToday && ` Today's rate: ₹${Number(rateToday).toFixed(2)} per £.`}
      </p>

      {kind === 'closing' && (
        <section className="card text-sm">
          <h2 className="mb-1 font-medium">{vendor.name} · {company} · {monthLabel(month)}</h2>
          {rec ? <p>Opening {money(rec.opening_balance, currency)} + purchases {money(rec.purchases, currency)} − credit notes {money(rec.credit_notes, currency)} − paid {money(rec.payments, currency)} = <b>closing due {money(rec.closing_balance, currency)}</b></p>
            : <p className="text-slate-500">Nothing with this supplier and company this month.</p>}
        </section>
      )}

      <PayForm key={`${vendor.id}-${company}-${kind}-${month}-${older}`} invoices={invoices} kind={kind} closingBalance={rec ? Number(rec.closing_balance) : null}
        vendorId={vendor.id} company={company} currency={currency} month={kind === 'other' ? monthStart(new Date()) : month} today={today}
        companies={companies.map((c) => ({ code: c.code, name: c.name }))} />

      {/* PAY-04 AC2: the rate Wise gave against the ECB rate of the day */}
      {!!recent?.length && (
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-medium">Recent payments to {vendor.name} ({company})</h2>
          <table className="table">
            <thead><tr><th>Paid on</th><th className="num">Amount</th><th className="num">£</th><th className="num">Wise rate</th><th className="num">ECB that day</th><th className="num">Difference</th><th className="num">Linked to invoices</th></tr></thead>
            <tbody>{recent.map((p: any) => (
              <tr key={p.id}>
                <td>{dateLabel(p.paid_on)}</td><td className="num">{money(p.amount, p.currency)}</td><td className="num">{money(p.amount_gbp, 'GBP')}</td>
                <td className="num">{p.wise_rate ?? '—'}</td><td className="num">{p.ecb_rate ? Number(p.ecb_rate).toFixed(2) : '—'}</td>
                <td className={`num ${Number(p.wise_vs_ecb_pct) < -1 ? 'text-red-600' : ''}`}>{p.wise_vs_ecb_pct == null ? '—' : `${Number(p.wise_vs_ecb_pct) > 0 ? '+' : ''}${p.wise_vs_ecb_pct}%`}</td>
                <td className="num">{money(p.linked, p.currency)}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-1 text-xs text-slate-500">A Wise rate more than 1% below the ECB rate is shown in red: you got fewer rupees per pound.</p>
        </section>
      )}
      <p className="text-xs"><Link href={qs({ kind: 'other' })} className="text-indigo-600 hover:underline dark:text-indigo-400">See every unpaid invoice</Link></p>
    </div>
  );
}
