import Link from 'next/link';
import { getProfile, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { dateLabel, monthLabel } from '@/lib/format';
import { gbp } from '@/lib/margin';
import { LOSS_PLATFORMS, lossSummary, monthlyLossReport, platformName } from '@/lib/losses';
import { returnLists } from '../returns/data';
import { UK_TZ } from '@/lib/tz';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Losses' };

/** LOS-01..LOS-03: every loss for a month, and the monthly report (net loss by type, company and platform). */
export default async function LossesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const month = /^\d{4}-\d{2}-01$/.test(sp.month ?? '') ? sp.month! : `${today.slice(0, 7)}-01`;
  const lists = await returnLists();
  const reasonOpts = lists.of('loss_reason', false);
  const company = sp.company?.toUpperCase() || '', reason = sp.reason && reasonOpts.some((x) => x.code === sp.reason) ? sp.reason : '', platform = LOSS_PLATFORMS.some(([k]) => k === sp.platform) ? sp.platform! : '';
  const supabase = await createClient();
  let q = supabase.from('v_losses').select('*').eq('month', month).order('occurred_on', { ascending: false }).order('id', { ascending: false }).limit(2000);
  if (company) q = q.eq('company_code', company);
  if (reason) q = q.eq('reason', reason);
  if (platform) q = q.eq('platform', platform);
  const yearAgo = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
  const monthEnd = (() => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  const [{ companies }, { data: rows, error }, { data: all }, { data: refunds }] = await Promise.all([
    referenceData(), q,
    supabase.from('v_losses').select('month, reason, company_code, platform, qty, goods_gbp, refund_gbp, reimbursed_gbp, net_gbp').gt('month', yearAgo).lte('month', month).limit(20000),
    // LOS-07: refunds given to buyers on customer returns this month (shown alongside the losses)
    supabase.from('returns').select('company_code, refund_gbp, return_postage_gbp').eq('kind', 'customer').gte('refund_on', month).lt('refund_on', monthEnd).limit(5000),
  ]);
  // the 12-month report, by reason (losses recorded before 5 Dec 2026 show their old type as its reason)
  const asReport = (xs: any[]) => xs.map((r) => ({ ...r, type: r.reason, recovered_gbp: r.reimbursed_gbp, net_loss_gbp: r.net_gbp }));
  const report = monthlyLossReport(asReport(all ?? []));
  const summary = lossSummary((rows ?? []) as any[]);
  const refundTotal = (refunds ?? []).reduce((t: number, r: any) => t + Number(r.refund_gbp ?? 0), 0);
  const postageTotal = (refunds ?? []).reduce((t: number, r: any) => t + Number(r.return_postage_gbp ?? 0), 0);
  const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const names = new Map(companies.map((c) => [c.code, c.name]));
  const qs = new URLSearchParams(Object.entries({ month, company, reason, platform }).filter(([, v]) => v) as [string, string][]);
  const shift = (n: number) => { const d = new Date(`${month}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };

  return (
    <div className="space-y-4">
      {sp.saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Recorded {sp.saved} loss{sp.saved === '1' ? '' : 'es'}.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Refunds &amp; losses</h1>
        <div className="flex gap-2">
          <a href={`/losses/export?${qs}`} className="btn-ghost border border-slate-300 dark:border-slate-700">Export CSV</a>
          {isStaff(me) && <Link href="/losses/new" className="btn">+ Record a loss</Link>}
        </div>
      </div>
      <p className="text-sm text-slate-500">Every loss in one place: box shortages, customer returns, Amazon removals and disposals, and losses entered by hand. Gross = units × landed cost + refund to the buyer; net = gross − reimbursements. ₹ is shown separately where the cost was in ₹; ₹ and £ are never added together.</p>

      <form className="flex flex-wrap items-end gap-2">
        <div className="flex items-end gap-1">
          <Link href={`/losses?${new URLSearchParams({ ...Object.fromEntries(qs), month: shift(-1) })}`} className="btn-ghost border border-slate-300 dark:border-slate-700" aria-label="Previous month">←</Link>
          <label><span className="label text-xs">Month</span><input type="month" name="m" defaultValue={month.slice(0, 7)} className="input w-40" /></label>
          <Link href={`/losses?${new URLSearchParams({ ...Object.fromEntries(qs), month: shift(1) })}`} className="btn-ghost border border-slate-300 dark:border-slate-700" aria-label="Next month">→</Link>
        </div>
        <label><span className="label text-xs">Company</span>
          <select name="company" defaultValue={company} className="input w-44"><option value="">All</option>{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label><span className="label text-xs">Reason</span>
          <select name="reason" defaultValue={reason} className="input w-56"><option value="">All reasons</option>{reasonOpts.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></label>
        <label><span className="label text-xs">Platform</span>
          <select name="platform" defaultValue={platform} className="input w-40"><option value="">All</option>{LOSS_PLATFORMS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <button className="btn" formAction="/losses/go">Show</button>
      </form>
      {error && <p className="text-red-600">{error.message}</p>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card"><div className="text-sm text-slate-500">Net loss · {monthLabel(month)}</div><div className="text-2xl font-semibold tabular-nums text-red-600 dark:text-red-400">{gbp(summary.total.net_gbp)}</div>
          {summary.total.net_inr !== 0 && <div className="text-xs text-slate-500">and {inr(summary.total.net_inr)}</div>}</div>
        <div className="card"><div className="text-sm text-slate-500">Gross</div><div className="text-2xl font-semibold tabular-nums">{gbp(summary.total.gross_gbp)}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Reimbursed</div><div className="text-2xl font-semibold tabular-nums text-emerald-600">{gbp(summary.total.reimbursed_gbp)}</div></div>
        <div className="card"><div className="text-sm text-slate-500">Refunds to buyers (returns)</div><div className="text-2xl font-semibold tabular-nums">{gbp(refundTotal)}</div>
          {postageTotal > 0 && <div className="text-xs text-slate-500">+ {gbp(postageTotal)} return postage</div>}</div>
        <div className="card"><div className="text-sm text-slate-500">Entries · units</div><div className="text-2xl font-semibold tabular-nums">{summary.total.entries} · {summary.total.units}</div></div>
      </section>

      {/* LOS-07 AC1: per company and per reason, ₹ and £ in separate columns */}
      <section className="grid gap-4 lg:grid-cols-2">
        {([['By company', summary.byCompany, (k: string) => names.get(k) ?? k], ['By reason', summary.byReason, (k: string) => lists.label('loss_reason', k)]] as const).map(([title, xs, label]) => (
          <div key={title} className="card overflow-x-auto">
            <h2 className="mb-2 font-medium">{title} · {monthLabel(month)}</h2>
            <table className="table">
              <thead><tr><th></th><th className="num">Gross £</th><th className="num">Reimbursed £</th><th className="num">Net £</th><th className="num">Gross ₹</th><th className="num">Reimbursed ₹</th><th className="num">Net ₹</th></tr></thead>
              <tbody>{xs.map((x) => (
                <tr key={x.key}><td>{label(x.key)}</td><td className="num">{gbp(x.gross_gbp)}</td><td className="num">{gbp(x.reimbursed_gbp)}</td><td className="num font-semibold">{gbp(x.net_gbp)}</td>
                  <td className="num">{x.gross_inr ? inr(x.gross_inr) : '—'}</td><td className="num">{x.reimbursed_inr ? inr(x.reimbursed_inr) : '—'}</td><td className="num">{x.net_inr ? inr(x.net_inr) : '—'}</td></tr>
              ))}{!xs.length && <tr><td colSpan={7} className="text-slate-500">Nothing this month.</td></tr>}</tbody>
            </table>
          </div>
        ))}
      </section>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Date</th><th>Reason</th><th>Company</th><th>Product</th><th className="num">Units</th><th className="num">Gross</th>
            <th className="num">Reimbursed</th><th className="num">Net loss</th><th>Source</th><th>Recorded by</th></tr></thead>
          <tbody>
            {(rows ?? []).map((l: any) => (
              <tr key={l.id}>
                <td className="whitespace-nowrap">{dateLabel(l.occurred_on)}</td>
                <td className="text-xs">{l.reason_label}</td>
                <td className="whitespace-nowrap">{l.company_name}<div className="text-xs text-slate-500">{l.platform ? platformName(l.platform) : ''}</div></td>
                <td><Link href={`/losses/${l.id}`} className="hover:underline">{l.product_name}</Link>
                  {l.value_missing && <div className="text-xs font-medium text-amber-600">Value needed</div>}
                  {l.value_by_hand && <div className="text-xs text-slate-500">Entered by hand</div>}</td>
                <td className="num">{l.qty}{l.units_open < l.qty && <div className="text-xs text-slate-500">{l.units_open} open</div>}</td>
                <td className="num">{gbp(Number(l.gross_gbp))}{l.goods_inr != null && <div className="text-xs text-slate-500">{inr(Number(l.goods_inr))}</div>}</td>
                <td className="num">{Number(l.reimbursed_gbp) ? gbp(Number(l.reimbursed_gbp)) : '—'}{Number(l.reimbursed_inr) > 0 && <div className="text-xs">{inr(Number(l.reimbursed_inr))}</div>}</td>
                <td className="num font-semibold">{gbp(Number(l.net_gbp))}</td>
                <td className="text-xs">{l.source_link ? <Link href={l.source_link} className="text-indigo-600 hover:underline dark:text-indigo-400">{l.source_label}</Link> : l.source === 'manual' ? 'Manual' : '—'}
                  {l.reference && <div className="text-slate-500">{l.reference}</div>}</td>
                <td className="text-xs">{l.recorded_by_name ?? '—'}</td>
              </tr>
            ))}
            {!rows?.length && <tr><td colSpan={10} className="py-6 text-center text-slate-500">No losses recorded for {monthLabel(month)}.</td></tr>}
          </tbody>
        </table>
      </div>

      {/* LOS-03: the monthly report */}
      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Monthly report: last 12 months to {monthLabel(month)}</h2>
        <table className="table">
          <thead><tr><th>Month</th><th className="num">Entries</th><th className="num">Units</th><th className="num">Goods</th><th className="num">Refunds</th>
            <th className="num">Reimbursed</th><th className="num">Net loss</th><th>By reason</th><th>By company</th></tr></thead>
          <tbody>
            {report.map((m) => (
              <tr key={m.month}>
                <td className="whitespace-nowrap"><Link href={`/losses?month=${m.month}`} className="hover:underline">{monthLabel(m.month)}</Link></td>
                <td className="num">{m.entries}</td><td className="num">{m.units}</td><td className="num">{gbp(m.goods)}</td><td className="num">{gbp(m.refund)}</td>
                <td className="num">{gbp(m.recovered)}</td><td className="num font-semibold">{gbp(m.net)}</td>
                <td className="text-xs">{Object.entries(m.byType).map(([k, v]) => `${lists.label('loss_reason', k)} ${gbp(v)}`).join(' · ')}</td>
                <td className="text-xs">{Object.entries(m.byCompany).map(([k, v]) => `${names.get(k) ?? k} ${gbp(v)}`).join(' · ')}</td>
              </tr>
            ))}
            {!report.length && <tr><td colSpan={9} className="py-6 text-center text-slate-500">No losses in the last 12 months.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
