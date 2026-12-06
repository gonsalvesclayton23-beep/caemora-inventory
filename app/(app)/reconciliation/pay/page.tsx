import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money } from '@/lib/format';
import { UK_TZ } from '@/lib/tz';
import { fxNote, groupPortions, invoiceWarnings, type LineCheck, type Portion } from '@/lib/payments';
import { purchaseVendors } from '@/lib/suppliers';
import { PayForm, type PayBox } from './PayForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pay supplier' };


/** PAY-07: the one place to pay a supplier: every unpaid box for the supplier and company, tick and pay (PAY-05), seeing first what changed. */
export default async function PayPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/');
  const sp = await searchParams;
  const { companies, vendors: all } = await referenceData();
  const vendors = purchaseVendors(all);
  const vendor = vendors.find((v) => String(v.id) === sp.vendor) ?? vendors.find((v) => v.name === 'Peace Enterprises') ?? vendors[0];
  const company = companies.find((c) => c.code === sp.company)?.code ?? companies[0]?.code ?? 'CMR';
  const currency = vendor.default_currency;
  const older = sp.older === '1';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const supabase = await createClient();

  // PAY-05 AC1: each box (and each product not boxed yet) with its goods, courier and total, per product
  // PAY-07 AC1: every box with something left to pay, whatever month it was bought in
  const q = supabase.from('v_payable_portions').select('*').eq('vendor_id', vendor.id).eq('company_code', company).eq('currency', currency).gt('left_to_pay', 0);
  const [{ data: portions }, { data: recent }, { data: fxToday }, { data: from }, { data: methods }] = await Promise.all([
    q.order('line_id').limit(2000),
    supabase.from('v_payment_rates').select('*').eq('vendor_id', vendor.id).eq('company_code', company).order('paid_on', { ascending: false }).limit(8),
    supabase.from('daily_fx_rates').select('inr_per_gbp').order('rate_date', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('settings').select('value').eq('key', 'invoice_payments_from').maybeSingle(),
    // PAY-06: "Paid with" is chosen from this list
    supabase.from('payment_methods').select('name').eq('active', true).order('sort_order').order('name'),
  ]);
  const linkFrom = String(from?.value ?? '2027-01-01');
  const shown = ((portions ?? []) as Portion[]).filter((p) => older || String(p.invoice_date ?? p.period_month) >= linkFrom || String(p.shipment_id) === sp.box);
  const items = groupPortions(shown).filter((i) => i.left > 0);
  const hiddenOlder = !older && ((portions ?? []) as Portion[]).length > shown.length;
  const keys = [...new Set(shown.map((p: any) => p.invoice_key))];
  const { data: checks } = keys.length
    ? await supabase.from('v_invoice_line_checks').select('*').eq('vendor_id', vendor.id).eq('company_code', company).eq('currency', currency).in('invoice_key', keys)
    : { data: [] as any[] };
  const rateToday = fxToday?.inr_per_gbp ? Number(fxToday.inr_per_gbp) : null;

  const boxes: PayBox[] = items.map((i) => ({
    key: i.key, item: i.item, label: i.label, date: i.sent ? dateLabel(i.sent) : null, invoices: i.invoices.join(', ') || null,
    products: i.products, units: i.units, goods: i.goods, courier: i.courier, total: i.value, paid: i.paid, left: i.left, status: i.status,
    warnings: invoiceWarnings((checks ?? []).filter((c: any) => i.lineIds.includes(c.line_id)) as LineCheck[], currency),
    fx: fxNote({ currency, total: i.value, gbp_at_entry: i.gbpAtEntry, rate_at_entry: i.gbpAtEntry ? i.value / i.gbpAtEntry : null,
      rate_today: rateToday, gbp_today: rateToday ? Math.round((i.value / rateToday) * 100) / 100 : null }),
  }));
  const preTicked = sp.box && boxes.some((b) => b.key === `box:${sp.box}`) ? [`box:${sp.box}`] : [];

  return (
    <div className="space-y-4">
      <Link href="/reconciliation" className="text-sm text-slate-500 hover:underline">← Reconciliation</Link>
      <header>
        <h1 className="text-2xl font-semibold">Pay supplier</h1>
        <p className="text-sm text-slate-500">Tick the boxes you are paying for, check the amount, enter how it was paid, and record it. Each box shows its products (goods + courier = total) and what went <span className="text-red-600">up (red)</span> or <span className="text-emerald-600">down (green)</span> since the last purchase, changes made after it was entered, courier checks and what the exchange rate does to its cost. It only informs you: nothing stops the payment.</p>
      </header>

      <form className="flex flex-wrap items-end gap-2">
        <label><span className="label">Supplier</span>
          <select name="vendor" defaultValue={vendor.id} className="input w-64">{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label><span className="label">Company</span>
          <select name="company" defaultValue={company} className="input w-48">{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <button className="btn">Show</button>
      </form>
      <p className="text-xs text-slate-500">
        Every {vendor.name} box for this company with something left to pay, oldest first.{rateToday && ` Today's rate: ₹${Number(rateToday).toFixed(2)} per £.`}
        {hiddenOlder && <> Boxes bought before {dateLabel(linkFrom)} are hidden (they were paid before payments were linked to boxes): <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/reconciliation/pay?vendor=${vendor.id}&company=${company}&older=1`}>show them</Link>.</>}
      </p>

      <PayForm key={`${vendor.id}-${company}-${older}-${sp.box ?? ''}`} boxes={boxes} methods={(methods ?? []).map((m: any) => m.name)} canAddMethod={isAdmin(me)}
        initialTicked={preTicked} vendorId={vendor.id} company={company} currency={currency} today={today}
        companies={companies.map((c) => ({ code: c.code, name: c.name }))} />

      {/* PAY-04 AC2: the rate Wise gave against the ECB rate of the day */}
      {!!recent?.length && (
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-medium">Recent payments to {vendor.name} ({company})</h2>
          <table className="table">
            <thead><tr><th>Paid on</th><th className="num">Amount</th><th className="num">£</th><th className="num">Wise rate</th><th className="num">ECB that day</th><th className="num">Difference</th><th className="num">Linked</th></tr></thead>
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
    </div>
  );
}
