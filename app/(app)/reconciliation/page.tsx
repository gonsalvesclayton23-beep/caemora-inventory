import { paidHow, paidShare, type BoxPaymentDetail } from '@/lib/paymentChange';
import { TreeBranch, TreeStart } from '@/components/TreeLink';
import { Fragment } from 'react';
import Link from 'next/link';
import { payTone } from '@/lib/payTone';
import { redirect } from 'next/navigation';
import { canViewMoney, getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, monthLabel, type Currency } from '@/lib/format';
import { monthBoxes, groupByPayment, type MonthBox, type MonthPortion, type PaymentOfBox } from '@/lib/reconciliation';
import { confirmPayment, matchPayment, settleMonth } from './actions';
import { CreditNoteForm, ReopenForm } from './forms';
import { SpendStrip } from '@/components/SpendStrip';
import { SpendChart } from '@/components/SpendChart';
import { lastMonths, monthSpend, paidFrom, spendSeries } from '@/lib/spend';

const RANGES = [['1', 'This month'], ['3', 'Last 3 months'], ['6', 'Last 6 months'], ['12', 'Last 12 months']] as const;

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reconciliation' };

const SYM: Record<string, string> = { INR: '₹', GBP: '£' };
const STATUS: Record<string, [string, string]> = {
  paid: ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'],
  part: ['Part paid', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  unpaid: ['Unpaid', 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'],
};

/** REC-11: a supplier's month, box by box: what each box cost, what has been paid on it and what is left to pay (₹ and £ apart). */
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

  const [{ data: portions }, { data: payments }, { data: credits }] = await Promise.all([
    // REC-11 AC1: this month's purchases, by box (PAY-05 shares), with what has been paid on each
    forCompany(supabase.from('v_payable_portions').select('line_id, shipment_id, company_code, currency, box_label, box_sent_on, box_status, product_name, units, value, paid, left_to_pay')
      .eq('vendor_id', vendor.id).eq('period_month', month!)).order('line_id').limit(3000),
    forCompany(supabase.from('payments').select('id, company_code, kind, amount, currency, amount_gbp, fx_rate, paid_on, method, paid_from, paid_from_company, reference, confirmed, notes')
      .eq('vendor_id', vendor.id).eq('period_month', month)).order('paid_on', { nullsFirst: false }).order('id'),
    // a credit note for all companies still belongs to one company's view of the supplier
    (company ? supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month').or(`company_code.eq.${company},company_code.is.null`)
             : supabase.from('credit_notes').select('id, company_code, amount, currency, reason, relates_to_month'))
      .eq('vendor_id', vendor.id).eq('period_month', month).order('id'),
  ]);
  // REC-13..REC-15: the month at a glance for all suppliers, purchases month by month, and how much each company paid
  const range = RANGES.some(([k]) => k === sp.range) ? sp.range! : '6';
  const chartMonths = lastMonths(month!, Number(range));
  const [{ data: allPortions }, { data: seriesRows }, { data: monthPayments }] = await Promise.all([
    forCompany(supabase.from('v_payable_portions').select('currency, value, paid, left_to_pay').eq('period_month', month!)).limit(10000),
    forCompany(supabase.from('v_payable_portions').select('period_month, currency, value, paid').in('period_month', chartMonths)).limit(30000),
    forCompany(supabase.from('payments').select('paid_from_company, paid_from, currency, amount, amount_gbp').eq('period_month', month!)).limit(5000),
  ]);
  const overview = monthSpend((allPortions ?? []) as any[]);
  const series = spendSeries((seriesRows ?? []) as any[], chartMonths);
  const payers = paidFrom((monthPayments ?? []) as any[], new Map(companies.map((c) => [c.code, c.name])));
  const topPaid = Math.max(1, ...payers.map((x) => x.gbp));
  const keep = (extra: Record<string, string>) => `/reconciliation?${new URLSearchParams({ ...(month ? { month } : {}), vendor: String(vendor.id), ...(company ? { company } : {}), ...extra })}`;

  const { rows, totals, currencies } = monthBoxes((portions ?? []) as MonthPortion[]);
  const boxCount = rows.filter((r) => r.shipmentId != null).length;

  // PAY-05 AC4: what each payment paid for; REC-11 AC3: what is not matched to any box
  const payIds = (payments ?? []).map((p: any) => p.id);
  const { data: paidFor } = payIds.length ? await supabase.from('v_payment_paid_for').select('payment_id, paid_for, linked').in('payment_id', payIds) : { data: [] as any[] };
  const forOf = new Map((paidFor ?? []).map((x: any) => [x.payment_id, x]));
  // PAY-11: how each box was paid (method, reference, date; one payment may have paid several boxes)
  const sids = rows.filter((r) => r.shipmentId != null).map((r) => r.shipmentId as number);
  const cols = 'shipment_id, payment_id, on_this_box, payment_amount, currency, amount_gbp, fx_rate, paid_on, method, reference, other_boxes, boxes_paid, box_label, box_sent_on';
  const { data: details } = sids.length ? await supabase.from('v_box_payment_details').select(cols).in('shipment_id', sids).order('paid_on') : { data: [] as any[] };
  // PAY-12: every box of a payment that paid several (other months' too), so it can be shown as one payment
  const multi = [...new Set((details ?? []).filter((d: any) => d.boxes_paid > 1).map((d: any) => d.payment_id as number))];
  const { data: allOfPayments } = multi.length ? await supabase.from('v_box_payment_details').select(cols).in('payment_id', multi) : { data: [] as any[] };
  const segments = groupByPayment(rows, [...(details ?? []), ...(allOfPayments ?? []).filter((x: any) => !sids.includes(x.shipment_id))] as PaymentOfBox[]);
  const howOf = new Map<number, BoxPaymentDetail[]>();
  for (const d of (details ?? []) as any[]) howOf.set(d.shipment_id, [...(howOf.get(d.shipment_id) ?? []), d]);
  const unmatchedOf = (p: any) => Math.round((Number(p.amount) - Number(forOf.get(p.id)?.linked ?? 0)) * 100) / 100;
  const unmatched = new Map<string, number>();
  for (const p of payments ?? []) if (unmatchedOf(p) > 0.005) unmatched.set(p.currency, (unmatched.get(p.currency) ?? 0) + unmatchedOf(p));
  const payCurrencies = [...new Set((payments ?? []).map((p: any) => p.currency as string))].sort((a, b) => (a === 'INR' ? 0 : 1) - (b === 'INR' ? 0 : 1));
  const showGbpOut = (payments ?? []).some((p: any) => p.currency !== 'GBP' && p.amount_gbp != null);

  const sym = (c: string) => SYM[c] ?? c;
  const m = (v: number | null | undefined, c: string) => money(v, c as Currency);
  const Chip = ({ s }: { s: string }) => <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS[s][1]}`}>{STATUS[s][0]}</span>;

  const colCount = (company ? 3 : 4) + currencies.length * 3 + 1;
  // one box's row; in a PAY-12 group it hangs off the payment above (sky lines) and says what that payment paid on it
  const BoxRow = ({ r, payShare }: { r: MonthBox; payShare?: { amount: number; currency: string; last: boolean; paymentId: number } }) => (
    <tr className={payShare ? 'border-l-4 border-l-sky-500' : ''}>
      <td className={payShare ? 'relative' : ''} style={payShare ? { paddingLeft: 48 } : undefined}>
        {payShare && <TreeBranch tone="sky" last={payShare.last} />}
        {r.shipmentId != null
          ? <Link href={`/shipments/${r.shipmentId}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{r.label}</Link>
          : <span className="text-slate-500">{r.label}</span>}
        {r.boxStatus && <div className="text-xs text-slate-500">{r.boxStatus.replace('_', ' ')}</div>}</td>
      {!company && <td>{r.company}</td>}
      <td className="whitespace-nowrap">{r.sent ? dateLabel(r.sent) : '—'}</td>
      <td className="num">{r.units}</td>
      {currencies.map((c) => r.money[c]
        ? [<td key={`${c}v`} className="num">{m(r.money[c].value, c)}</td>, <td key={`${c}p`} className={`num ${payTone('paid', r.money[c].paid)}`}>{r.money[c].paid ? m(r.money[c].paid, c) : '—'}</td>,
           <td key={`${c}l`} className={`num font-medium ${payTone('left', r.money[c].left)}`}>{m(r.money[c].left, c)}</td>]
        : [<td key={`${c}v`} />, <td key={`${c}p`} />, <td key={`${c}l`} />])}
      <td><Chip s={r.status} />
        {payShare && <div className="mt-1 text-xs font-medium text-sky-700 dark:text-sky-300">{m(payShare.amount, payShare.currency)} from the payment above</div>}
        {/* PAY-11 AC2: how it was paid (a box in a PAY-12 group: only its other payments, the group's is above) */}
        {r.shipmentId != null && (howOf.get(r.shipmentId) ?? []).filter((d) => d.payment_id !== payShare?.paymentId).map((d) => (
          <div key={d.payment_id} className="mt-1 max-w-xs text-xs">
            <div className="font-medium text-emerald-800 dark:text-emerald-300">{paidHow(d)}</div>
            <div className="text-slate-500">{paidShare(d)}</div>
          </div>
        ))}</td>
    </tr>
  );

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
        {sp.range && <input type="hidden" name="range" value={sp.range} />}
        <button className="btn">Show</button>
      </form>

      {/* REC-13 AC1: the month at a glance, every supplier: bought, paid and left, ₹ and £ apart */}
      <SpendStrip spend={overview} title={`${monthLabel(month!)} at a glance · all suppliers${companyName ? ` · ${companyName}` : ''}`}
        note="Everything bought this month from every supplier (goods and courier, by box). The supplier's own figures are further down." />

      {/* REC-15 AC1: which company paid how much this month, ₹ and the £ that left its account */}
      <section className="card space-y-3">
        <h2 className="font-semibold">Paid from each company · {monthLabel(month!)}</h2>
        {payers.length === 0 ? <p className="text-sm text-slate-500">No payments recorded this month.</p> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {payers.map((x) => (
              <div key={x.key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-2"><span className="font-medium">{x.label}</span>
                  <span className="text-xs text-slate-500">{x.payments} payment{x.payments === 1 ? '' : 's'}</span></div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{money(x.gbp, 'GBP')}</div>
                <div className="text-xs text-slate-500">left the account{x.gbpMissing ? ` (+ ${x.gbpMissing} payment${x.gbpMissing === 1 ? '' : 's'} with no £ recorded)` : ''}</div>
                {x.inr > 0 && <div className="mt-1 text-sm tabular-nums">{money(x.inr, 'INR')} <span className="text-slate-500">sent in rupees</span></div>}
                <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.round((x.gbp / topPaid) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* REC-14 AC1: purchases per month in ₹ and £, for this month or the last 3, 6 or 12 */}
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Purchases month by month · all suppliers</h2>
          <nav className="flex flex-wrap gap-1 text-sm" aria-label="Period">
            {RANGES.map(([k, label]) => (
              <Link key={k} href={keep({ range: k })} className={`rounded-full border px-3 py-0.5 ${range === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-slate-700'}`}>{label}</Link>
            ))}
          </nav>
        </div>
        <SpendChart data={series} highlight={month} />
      </section>

      {/* REC-11 AC1: the summary is the total of the boxes table below, so they always agree */}
      <section className="card space-y-3">
        <h2 className="font-medium">{vendor.name}{companyName ? ` · ${companyName}` : ' · all companies'} · {month && monthLabel(month)}
          {period?.status === 'settled' && <span className="ml-2 text-sm font-normal text-emerald-600">✓ settled</span>}</h2>
        {currencies.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {currencies.map((c) => (
              <div key={c} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <div className="text-sm text-slate-500">Left to pay ({sym(c)})</div>
                <div className={`text-3xl tabular-nums ${payTone('left', totals[c].left)}`}>{m(totals[c].left, c)}</div>
                <div className="mt-1 text-sm tabular-nums text-slate-600 dark:text-slate-300">Bought {m(totals[c].value, c)} − paid <span className={payTone('paid', totals[c].paid)}>{m(totals[c].paid, c)}</span></div>
                {/* REC-12 AC1: paying is done on Pay supplier */}
                {isAdmin(me) && totals[c].left > 0.005 && c === vendor.default_currency && (
                  <Link className="btn mt-2 text-xs" href={`/reconciliation/pay?vendor=${vendor.id}${company ? `&company=${company}` : ''}`}>Pay boxes</Link>)}
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">Nothing bought from {vendor.name}{companyName ? ` for ${companyName}` : ''} this month.</p>}
        {[...unmatched].map(([c, v]) => (
          <p key={c} className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {m(v, c)} paid this month is not matched to a box (from older payments, or more than this month&apos;s boxes came to). See &quot;Not matched&quot; under Payments.</p>
        ))}
      </section>

      {/* REC-11 AC1: box by box, ₹ and £ in their own columns */}
      {rows.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-medium">Bought this month · {boxCount} box{boxCount === 1 ? '' : 'es'}</h2>
          <table className="table">
            <thead>
              <tr><th rowSpan={2}>Box</th>{!company && <th rowSpan={2}>Co.</th>}<th rowSpan={2}>Sent</th><th rowSpan={2} className="num">Units</th>
                {currencies.map((c) => <th key={c} colSpan={3} className="text-center">{c === 'INR' ? 'Rupees (₹)' : c === 'GBP' ? 'Pounds (£)' : c}</th>)}<th rowSpan={2} /></tr>
              <tr>{currencies.map((c) => [<th key={`${c}v`} className="num">Total</th>, <th key={`${c}p`} className="num">Paid</th>, <th key={`${c}l`} className="num">Left to pay</th>])}</tr>
            </thead>
            <tbody>{segments.map((seg) => seg.kind === 'box'
              ? <BoxRow key={seg.row.key} r={seg.row} />
              : (
                // PAY-12: one payment that paid several boxes: the payment on top, lines down to each box, the sum underneath
                <Fragment key={`pay-${seg.payment.payment_id}`}>
                  <tr className="bg-sky-50 dark:bg-sky-950/40">
                    <td colSpan={colCount} className="relative border-l-4 border-l-sky-500" style={{ paddingLeft: 32 }}>
                      <TreeStart tone="sky" />
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="rounded bg-sky-600 px-2 py-0.5 text-xs font-semibold text-white">ONE PAYMENT · {seg.payment.boxes_paid} BOXES</span>
                        <b className="text-base tabular-nums">{m(seg.payment.payment_amount, seg.payment.currency)}</b>
                        <span className="font-medium">{paidHow(seg.payment)}</span>
                        {seg.payment.amount_gbp != null && seg.payment.currency !== 'GBP' && <span className="text-xs text-slate-500">£{Number(seg.payment.amount_gbp).toLocaleString('en-GB', { minimumFractionDigits: 2 })} left the account</span>}
                        {isAdmin(me) && <Link href={`/reconciliation/payments/${seg.payment.payment_id}`} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">Change payment</Link>}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">This one payment paid the {seg.rows.length} boxes below{seg.elsewhere ? ` and ${seg.elsewhere} box${seg.elsewhere === 1 ? '' : 'es'} in another month` : ''}.</div>
                    </td>
                  </tr>
                  {seg.rows.map((r, i) => <BoxRow key={r.key} r={r} payShare={{ amount: seg.shares[i], currency: seg.payment.currency, last: i === seg.rows.length - 1, paymentId: seg.payment.payment_id }} />)}
                  <tr className="bg-sky-50/60 dark:bg-sky-950/20">
                    <td colSpan={colCount} className="border-l-4 border-l-sky-500 text-xs tabular-nums" style={{ paddingLeft: 32 }}>
                      <b>{m(seg.payment.payment_amount, seg.payment.currency)}</b> = {seg.shares.map((v) => m(v, seg.payment.currency)).join(' + ')}
                      {seg.elsewhereAmount > 0.005 && <> + {m(seg.elsewhereAmount, seg.payment.currency)} (other month)</>}
                      {seg.notOnABox > 0.005 && <> + <span className="text-amber-700 dark:text-amber-400">{m(seg.notOnABox, seg.payment.currency)} not on a box</span></>}
                    </td>
                  </tr>
                </Fragment>
              ))}</tbody>
            <tfoot><tr className="font-semibold">
              <td colSpan={company ? 2 : 3}>Total</td><td className="num">{rows.reduce((n, r) => n + r.units, 0)}</td>
              {currencies.map((c) => [<td key={`${c}v`} className="num">{m(totals[c].value, c)}</td>, <td key={`${c}p`} className={`num ${payTone('paid', totals[c].paid)}`}>{m(totals[c].paid, c)}</td>,
                <td key={`${c}l`} className={`num ${payTone('left', totals[c].left)}`}>{m(totals[c].left, c)}</td>])}<td />
            </tr></tfoot>
          </table>
        </section>
      )}

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Payments this month</h2>
        {payments?.length ? (
          <table className="table">
            <thead><tr><th>Date</th>{!company && <th>Co.</th>}
              {payCurrencies.map((c) => <th key={c} className="num">Paid ({sym(c)})</th>)}
              {showGbpOut && <th className="num">£ that left the account</th>}
              <th>Paid with</th><th>Paid for</th><th className="num">Not matched</th><th /></tr></thead>
            <tbody>
              {(payments ?? []).map((p: any) => {
                const onBehalf = p.paid_from_company !== p.company_code;
                const left = unmatchedOf(p);
                return (
                  <tr key={p.id} className={p.confirmed ? '' : 'text-amber-700 dark:text-amber-400'}>
                    <td className="whitespace-nowrap">{dateLabel(p.paid_on)}<div className="text-xs text-slate-500">{p.kind}{!p.confirmed && ' · not confirmed'}</div></td>
                    {!company && <td>{p.company_code}</td>}
                    {payCurrencies.map((c) => <td key={c} className="num font-medium">{p.currency === c ? m(p.amount, c) : ''}</td>)}
                    {showGbpOut && <td className="num">{p.currency !== 'GBP' && p.amount_gbp != null ? <>{money(p.amount_gbp, 'GBP')}{p.fx_rate && <div className="text-xs text-slate-500">at {p.fx_rate}</div>}</> : ''}</td>}
                    <td className="text-xs">{[p.method, p.reference].filter(Boolean).join(' · ')}
                      {/* REC-02 AC2: paid from another company's (or a personal) account */}
                      {onBehalf && <div><span className="rounded bg-amber-100 px-1.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200">from {p.paid_from_company ?? p.paid_from ?? '?'}</span></div>}</td>
                    <td className="text-xs">
                      {/* PAY-12 AC4: say plainly when one payment paid several boxes */}
                      {segments.some((g) => g.kind === 'payment' && g.payment.payment_id === p.id) && <div className="mb-0.5"><span className="rounded bg-sky-600 px-1.5 py-0.5 font-semibold text-white">One payment · {segments.find((g): g is Extract<typeof g, { kind: 'payment' }> => g.kind === 'payment' && g.payment.payment_id === p.id)!.payment.boxes_paid} boxes</span></div>}
                      {forOf.get(p.id)?.paid_for ?? '—'}</td>
                    <td className={`num ${left > 0.005 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-400'}`}>{left > 0.005 ? m(left, p.currency) : '—'}</td>
                    <td className="space-y-1">
                      {/* REC-11 AC3 */}
                      {/* PAY-10: correct the amount, details and the boxes it paid */}
                      {isAdmin(me) && <Link href={`/reconciliation/payments/${p.id}`} className="btn-ghost block text-xs">Change</Link>}
                      {isAdmin(me) && left > 0.005 && <form action={matchPayment}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost text-xs">Match to boxes</button></form>}
                      {!p.confirmed && isAdmin(me) && <form action={confirmPayment}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost text-xs">Confirm paid</button></form>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="text-sm text-slate-500">No payments this month.</p>}
        <p className="mt-2 text-xs text-slate-500">Payments are made on Pay supplier, where you tick the boxes; &quot;Change&quot; corrects a payment and the boxes it paid (e.g. one transfer for several boxes). &quot;Not matched&quot; is money from older payments not yet taken off any box: &quot;Match to boxes&quot; takes it off this month&apos;s boxes still to pay, oldest first.</p>
      </section>

      {!!credits?.length && (
        <section className="card">
          <h2 className="mb-2 font-medium">Credit notes this month</h2>
          <ul className="space-y-1 text-sm">
            {credits.map((c: any) => <li key={c.id}>{c.company_code ?? 'All companies'} · {money(c.amount, c.currency)} · {c.reason}</li>)}
          </ul>
          <p className="mt-1 text-xs text-slate-500">Credit notes are not taken off any box; they reduce what is owed to the supplier overall.</p>
        </section>
      )}

      {isAdmin(me) && month && <CreditNoteForm month={month} vendorId={vendor.id} currency={vendor.default_currency} companies={companies} periods={periods} />}
    </div>
  );
}
