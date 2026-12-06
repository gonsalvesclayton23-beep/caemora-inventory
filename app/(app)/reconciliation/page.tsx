import Link from 'next/link';
import { redirect } from 'next/navigation';
import { canViewMoney, getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, monthLabel, type Currency } from '@/lib/format';
import { groupPortions, type Portion } from '@/lib/payments';
import { balanceBlocks, paymentBalances } from '@/lib/reconciliation';
import { confirmPayment, settleMonth } from './actions';
import { CreditNoteForm, PaymentForm, ReopenForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reconciliation' };

const SYM: Record<string, string> = { INR: '₹', GBP: '£' };
const STATUS: Record<string, [string, string]> = {
  paid: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'],
  part: ['Part paid', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  unpaid: ['Unpaid', 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'],
};

/** REC-01..04, REC-08..10: what a supplier is owed, by company, and how the month got there. */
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
  const companyName = companies.find((c) => c.code === company)?.name;
  const supabase = await createClient();
  const forCompany = <T,>(q: T): T => (company ? (q as any).eq('company_code', company) : q);

  const [{ data: recRows }, { data: payments }, { data: credits }, { data: methods }, { data: portions }] = await Promise.all([
    // REC-10 AC1: every month up to this one, so companies with nothing this month still show what they owe
    supabase.from('v_reconciliation').select('company_code, currency, period_month, opening_balance, purchases, credit_notes, payments, unconfirmed_payments, closing_balance')
      .eq('vendor_id', vendor.id).lte('period_month', month!),
    forCompany(supabase.from('payments').select('id, company_code, kind, amount, currency, amount_gbp, fx_rate, paid_on, method, paid_from, paid_from_company, reference, confirmed, notes')
      .eq('vendor_id', vendor.id).eq('period_month', month)).order('paid_on', { nullsFirst: false }).order('id'),
    // a credit note for all companies still belongs to one company's view of the supplier
    (company ? supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month').or(`company_code.eq.${company},company_code.is.null`)
             : supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month'))
      .eq('vendor_id', vendor.id).eq('period_month', month).order('id'),
    // PAY-06: "Paid with" comes from this list
    supabase.from('payment_methods').select('name').eq('active', true).order('sort_order').order('name'),
    // REC-10 AC3: what was bought this month, by box (PAY-05 portions), so it adds up to "Bought this month"
    forCompany(supabase.from('v_payable_portions').select('*').eq('vendor_id', vendor.id).eq('period_month', month!)).order('line_id').limit(3000),
  ]);
  const blocks = balanceBlocks((recRows ?? []) as any[], month!, company);

  // PAY-05 AC4: what each payment paid for (boxes, or products not yet boxed)
  const payIds = (payments ?? []).map((p: any) => p.id);
  const { data: paidFor } = payIds.length ? await supabase.from('v_payment_paid_for').select('payment_id, paid_for, linked').in('payment_id', payIds) : { data: [] as any[] };
  const forOf = new Map((paidFor ?? []).map((x: any) => [x.payment_id, x]));
  // REC-09: what was due before and after each payment (per company, in date order)
  const dueAround = paymentBalances(((recRows ?? []) as any[]).filter((r) => r.period_month === month), (payments ?? []) as any[]);
  // REC-10 AC4: money paid this month that is not linked to any box
  const onAccount = new Map<string, number>();
  for (const p of payments ?? []) {
    if (!p.confirmed) continue;
    const left = Number(p.amount) - Number(forOf.get(p.id)?.linked ?? 0);
    if (left > 0.005) onAccount.set(p.currency, (onAccount.get(p.currency) ?? 0) + left);
  }

  // REC-10 AC3: the month's purchases by box, per currency (a box's company and status come from its portions)
  const byCur = new Map<string, Portion[]>();
  const boxCo = new Map<string, string>();
  const boxStatus = new Map<string, string>();
  for (const p of (portions ?? []) as any[]) {
    (byCur.get(p.currency) ?? byCur.set(p.currency, []).get(p.currency)!).push(p);
    const k = p.shipment_id != null ? `box:${p.shipment_id}` : `line:${p.line_id}`;
    boxCo.set(k, p.company_code); if (p.box_status) boxStatus.set(k, p.box_status);
  }
  const bought = [...byCur].sort(([a], [b]) => (a === 'INR' ? 0 : 1) - (b === 'INR' ? 0 : 1)).map(([currency, list]) => {
    const items = groupPortions(list);
    const t = items.reduce((s, i) => ({ units: s.units + i.units, goods: s.goods + i.goods, courier: s.courier + i.courier, value: s.value + i.value, paid: s.paid + i.paid, left: s.left + i.left }),
      { units: 0, goods: 0, courier: 0, value: 0, paid: 0, left: 0 });
    return { currency, items, t };
  });
  const boxCount = bought.reduce((n, b) => n + b.items.filter((i) => i.key.startsWith('box:')).length, 0);
  const sym = (c: string) => SYM[c] ?? c;
  const m = (v: number | null | undefined, c: string) => money(v, c as Currency);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Reconciliation</h1>
        <div className="flex flex-wrap items-center gap-2">
          {/* PAY-02: pay a supplier against its boxes */}
          {isAdmin(me) && <Link href="/reconciliation/pay" className="btn">Pay supplier</Link>}
          {isAdmin(me) && period && (period.status === 'open'
            ? <form action={settleMonth}><input type="hidden" name="month" value={month} /><button className="btn-ghost border border-slate-300 dark:border-slate-700">Settle {monthLabel(month!)}</button></form>
            : <ReopenForm month={month!} />)}
        </div>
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

      {/* REC-10 AC2: the answer first: what is owed now */}
      <section className="card space-y-4">
        <div>
          <h2 className="font-medium">{vendor.name}{companyName ? ` · ${companyName}` : ' · all companies'} · {month && monthLabel(month)}
            {period?.status === 'settled' && <span className="ml-2 text-sm font-normal text-emerald-600">✓ settled</span>}</h2>
          <p className="text-xs text-slate-500">Balance due = owed at start of month + bought this month − credit notes − paid this month. A minus means paid in advance.</p>
        </div>
        {blocks.length ? blocks.map((b) => (
          <div key={b.currency} className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-sm text-slate-500">Balance due{blocks.length > 1 ? ` (${sym(b.currency)})` : ''}</span>
              <span className={`text-3xl font-semibold tabular-nums ${b.total.due < 0 ? 'text-emerald-600' : ''}`}>{m(b.total.due, b.currency)}</span>
              {b.total.unconfirmed > 0 && <span className="text-sm text-amber-600">{m(b.total.unconfirmed, b.currency)} more paid but not confirmed yet</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead><tr><th>Company</th><th className="num">Owed at start of month</th><th className="num">+ Bought this month</th><th className="num">− Credit notes</th><th className="num">− Paid this month</th><th className="num">= Balance due</th></tr></thead>
                <tbody>{b.rows.map((r) => (
                  <tr key={r.company ?? 'all'}>
                    <td>{r.company ? (companies.find((c) => c.code === r.company)?.name ?? r.company) : 'Credit notes for all companies'}</td>
                    <td className="num">{m(r.opening, b.currency)}</td>
                    <td className="num">{r.bought ? m(r.bought, b.currency) : '—'}</td>
                    <td className="num">{r.credits ? m(r.credits, b.currency) : '—'}</td>
                    <td className="num">{r.paid ? m(r.paid, b.currency) : '—'}{r.unconfirmed > 0 && <div className="text-xs text-amber-600">+{m(r.unconfirmed, b.currency)} not confirmed</div>}</td>
                    <td className={`num font-medium ${r.due < 0 ? 'text-emerald-600' : ''}`}>{m(r.due, b.currency)}</td>
                  </tr>
                ))}</tbody>
                {b.rows.length > 1 && (
                  <tfoot><tr className="font-semibold">
                    <td>Total {sym(b.currency)}</td><td className="num">{m(b.total.opening, b.currency)}</td><td className="num">{m(b.total.bought, b.currency)}</td>
                    <td className="num">{m(b.total.credits, b.currency)}</td><td className="num">{m(b.total.paid, b.currency)}</td>
                    <td className={`num ${b.total.due < 0 ? 'text-emerald-600' : ''}`}>{m(b.total.due, b.currency)}</td>
                  </tr></tfoot>
                )}
              </table>
            </div>
          </div>
        )) : <p className="text-sm text-slate-500">Nothing owed to or by {vendor.name}{companyName ? ` for ${companyName}` : ''}.</p>}
      </section>

      {/* REC-10 AC3: "Bought this month", box by box */}
      <section className="card overflow-x-auto">
        <h2 className="mb-1 font-medium">Bought this month · {boxCount} box{boxCount === 1 ? '' : 'es'}</h2>
        <p className="mb-2 text-xs text-slate-500">Each box&apos;s value is goods + courier. Paid / Part paid / Unpaid counts payments made by box on Pay supplier.</p>
        {bought.length ? (
          <table className="table">
            <thead><tr><th>Box</th>{!company && <th>Co.</th>}<th>Sent</th><th className="num">Units</th><th className="num">Goods</th><th className="num">Courier</th><th className="num">Total</th><th className="num">Left to pay</th><th /></tr></thead>
            {bought.map(({ currency, items, t }) => (
              <tbody key={currency}>
                {items.map((i) => (
                  <tr key={i.key}>
                    <td>{i.key.startsWith('box:')
                      ? <Link href={`/shipments/${i.key.slice(4)}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{i.label}</Link>
                      : <span className="text-slate-500">{i.label}</span>}
                      {boxStatus.get(i.key) && <div className="text-xs text-slate-500">{boxStatus.get(i.key)!.replace('_', ' ')}</div>}</td>
                    {!company && <td>{boxCo.get(i.key)}</td>}
                    <td className="whitespace-nowrap">{i.key.startsWith('box:') ? dateLabel(i.sent) : '—'}</td>
                    <td className="num">{i.units}</td>
                    <td className="num">{m(i.goods, currency)}</td>
                    <td className="num">{m(i.courier, currency)}</td>
                    <td className="num font-medium">{m(i.value, currency)}</td>
                    <td className="num">{m(i.left, currency)}</td>
                    <td><span className={`rounded px-1.5 py-0.5 text-xs ${STATUS[i.status][1]}`}>{STATUS[i.status][0]}</span></td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td colSpan={company ? 2 : 3}>{`Total ${sym(currency)}`}</td><td className="num">{t.units}</td><td className="num">{m(t.goods, currency)}</td>
                  <td className="num">{m(t.courier, currency)}</td><td className="num">{m(t.value, currency)}</td><td className="num">{m(t.left, currency)}</td><td />
                </tr>
              </tbody>
            ))}
          </table>
        ) : <p className="text-sm text-slate-500">Nothing bought from {vendor.name}{companyName ? ` for ${companyName}` : ''} this month.</p>}
        {[...onAccount].map(([c, v]) => (
          <p key={c} className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {m(v, c)} paid this month is not linked to a box (on account). It still counts in the balance due; boxes show as paid only when paid on <b>Pay supplier</b>.</p>
        ))}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Paid this month</h2>
        {payments?.length ? (
          <table className="table">
            <thead><tr><th>Date</th>{!company && <th>Co.</th>}<th className="num">Due before</th><th className="num">Paid</th><th className="num">Due after</th><th>Paid with</th><th>Paid for</th><th /></tr></thead>
            <tbody>
              {(payments ?? []).map((p: any) => {
                const onBehalf = p.paid_from_company !== p.company_code;
                const f = forOf.get(p.id);
                const d = dueAround.get(p.id);
                return (
                  <tr key={p.id} className={p.confirmed ? '' : 'text-amber-700 dark:text-amber-400'}>
                    <td className="whitespace-nowrap">{dateLabel(p.paid_on)}<div className="text-xs text-slate-500">{p.kind}</div></td>
                    {!company && <td>{p.company_code}</td>}
                    <td className="num text-slate-500">{m(d?.before, p.currency)}</td>
                    <td className="num font-medium">{m(p.amount, p.currency)}
                      {p.amount_gbp != null && p.currency !== 'GBP' && <div className="text-xs font-normal text-slate-500">{money(p.amount_gbp, 'GBP')}{p.fx_rate ? ` at ${p.fx_rate}` : ''}</div>}</td>
                    <td className={`num font-medium ${Number(d?.after) < 0 ? 'text-emerald-600' : ''}`}>{m(d?.after, p.currency)}{!p.confirmed && <div className="text-xs font-normal">not deducted yet</div>}</td>
                    <td className="text-xs">{[p.method, p.reference].filter(Boolean).join(' · ')}
                      {/* REC-02 AC2: paid from another company's (or a personal) account */}
                      {onBehalf && <div><span className="rounded bg-amber-100 px-1.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200">from {p.paid_from_company ?? p.paid_from ?? '?'}</span></div>}</td>
                    <td className="text-xs">{f?.paid_for ?? <span className="text-amber-700 dark:text-amber-400">on account</span>}
                      {f && Number(f.linked) < Number(p.amount) - 0.005 && <div className="text-amber-700 dark:text-amber-400">{m(Number(p.amount) - Number(f.linked), p.currency)} on account</div>}</td>
                    <td>{!p.confirmed && isAdmin(me) && <form action={confirmPayment}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost text-xs">Confirm paid</button></form>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="text-sm text-slate-500">No payments this month.</p>}
        <p className="mt-2 text-xs text-slate-500">Due before / after: what that company owed for the month before and after each payment, in date order; after the last one is its balance due. Unconfirmed payments are not deducted.</p>
      </section>

      {!!credits?.length && (
        <section className="card">
          <h2 className="mb-2 font-medium">Credit notes this month</h2>
          <ul className="space-y-1 text-sm">
            {credits.map((c: any) => <li key={c.id}>{c.company_code ?? 'All companies'} · {money(c.amount, c.currency)} · {c.reason}</li>)}
          </ul>
        </section>
      )}

      {isAdmin(me) && month && (
        <div className="grid gap-4 lg:grid-cols-2">
          <PaymentForm month={month} vendorId={vendor.id} currency={vendor.default_currency} companies={companies} methods={(methods ?? []).map((x: any) => x.name)} />
          <CreditNoteForm month={month} vendorId={vendor.id} currency={vendor.default_currency} companies={companies} periods={periods} />
        </div>
      )}
    </div>
  );
}
