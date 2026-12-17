import Link from 'next/link';
import { Suspense } from 'react';
import { after } from 'next/server';
import { quoteOfDay } from '@/lib/quotes';
import { canViewMoney, getProfile, isAdmin, isSuperAdmin, type Profile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { byCompanyOrder, referenceData } from '@/lib/data';
import { money, monthLabel } from '@/lib/format';
import { monthStart, money2 } from '@/lib/tz';
import { Clocks } from '@/components/Clocks';
import { OriginCharts } from '@/components/OriginCharts';
import { originSeries, ORIGINS } from '@/lib/origin';
import { FxCard } from '@/components/FxCard';
import { latestRate, last30Days } from '@/lib/fx';
import { UK_TZ } from '@/lib/tz';
import { CompanyTicker } from '@/components/CompanyTicker';
import { DispatchPanel } from '@/components/DispatchPanel';
import { issuesHref } from '@/lib/issues';
import { dashboardSalesMonths, GROUP_COMPANIES, GROUP_NAME, groupMonth, salesTiles } from '@/lib/sales';
import { SalesBars } from '@/components/SalesBars';
import { SalesViewProvider, SalesViewSwitch } from '@/components/SalesView';

export const dynamic = 'force-dynamic';

/** NFR-10: the top of the dashboard (title, clocks, quote of the day, ticker) is drawn straight away; the figures stream in
 *  underneath as soon as they are read (one round of reading, see DashboardData). */
export default function Dashboard() {
  // DSH-01/02: the current month is the UK month
  const month = monthStart(new Date());
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const q = quoteOfDay(today);
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-slate-500">{monthLabel(month)}<Suspense fallback={null}><PeriodStatus month={month} /></Suspense></p>
        </div>
        <Clocks />
      </header>

      {/* DSH-10: a business-mindset quote, the same for everyone all day (UK date) */}
      <figure className="rounded-xl border-l-4 border-indigo-500 bg-indigo-50 px-4 py-3 dark:bg-indigo-950/40">
        <div className="text-xs font-medium uppercase tracking-wide text-indigo-700 dark:text-indigo-300">Quote of the day</div>
        <blockquote className="mt-1 text-lg font-medium text-slate-800 dark:text-slate-100">&ldquo;{q.text}&rdquo;</blockquote>
        <figcaption className="mt-1 text-sm text-slate-600 dark:text-slate-400">— {q.by}</figcaption>
      </figure>

      <CompanyTicker />

      <Suspense fallback={<DashboardSkeleton />}><DashboardData month={month} today={today} /></Suspense>
    </div>
  );
}

const bar = 'rounded-md bg-slate-200 dark:bg-slate-800';
/** NFR-10: the outline shown while the figures are read. */
function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading figures" className="animate-pulse space-y-6">
      <div className={`${bar} h-24`} />
      <div className={`${bar} h-72`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`${bar} h-20`} />)}</div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

type Db = Awaited<ReturnType<typeof createClient>>;
/** What each company owes Peace (its latest month with activity); only for those who can see money. */
async function owedToPeace(supabase: Db, me: Profile): Promise<{ data: any[] | null }> {
  if (!canViewMoney(me)) return { data: [] };
  return supabase.from('v_reconciliation').select('company_code, closing_balance, period_month')
    .eq('vendor_name', 'Peace Enterprises').eq('currency', 'INR').not('company_code', 'is', null)
    .order('period_month', { ascending: false }).limit(2000);
}
/** FX-03 AC2: the month's rupee payments that make up its Wise rate (those who can see money). */
async function monthRupeePayments(supabase: Db, me: Profile, month: string): Promise<{ data: any[] | null }> {
  if (!canViewMoney(me)) return { data: null };
  return supabase.from('payments').select('id, amount, amount_gbp, paid_on, reference, vendors(name)')
    .eq('period_month', month).eq('currency', 'INR').eq('confirmed', true).gt('amount_gbp', 0).gt('amount', 0).order('paid_on');
}
/** FX-01: the ₹/£ rate has dropped below what product margins were worked out on (admins). */
async function fxDropFlag(supabase: Db, me: Profile): Promise<{ data: { message: string } | null }> {
  if (!isAdmin(me)) return { data: null };
  return supabase.from('flags').select('message').eq('rule', 'fx_rate_drop').eq('status', 'open').maybeSingle();
}

/** NFR-10: every figure on the dashboard, read in one round. */
async function DashboardData({ month, today }: { month: string; today: string }) {
  const supabase = await createClient();
  // DSH-09: the same 12 complete months as the Sales tab's "Last 12 months", so the two totals always agree
  const months12 = dashboardSalesMonths(today);
  // INV-04, DSP-03, not-in-shipment: the daily checks (run by the first page opened each day) no longer hold the page up;
  // they finish after it is sent, so on that first open the warning counts can be a moment behind
  after(Promise.resolve(supabase.rpc('refresh_daily_checks_if_due', {})).then(() => undefined));

  // who is signed in is already known from the menu (read once per page); the reads that depend on the role start as soon
  // as it is, alongside everything else
  const meP = getProfile();
  const [
    me, { companies },
    { data: flags }, { count: inTransit }, { data: monthly },
    { data: dailyRows }, { data: wiseRow }, { data: monthLines }, { data: owedRows },
    { data: originRows }, { data: dispatchRows }, { data: salesRows }, { data: fxDrop }, { data: wisePayments },
  ] = await Promise.all([
    meP, referenceData(),
    supabase.from('flags').select('rule, severity').eq('status', 'open').limit(10000),
    supabase.from('shipments').select('id', { count: 'exact', head: true }).eq('status', 'in_transit'),
    supabase.rpc('dashboard_monthly', { p_months: 12, p_end: month }),
    // UI-04: today's ECB rate (or the last published), this month's Wise rate (decision: current month only), 30 days of history
    supabase.from('daily_fx_rates').select('rate_date, inr_per_gbp, fetched_at').order('rate_date', { ascending: false }).limit(40),
    supabase.from('fx_rates').select('inr_per_gbp, source, updated_at').eq('month', month).maybeSingle(),
    supabase.from('v_purchase_lines').select('company_code, line_total_inr, line_total_gbp, qty').eq('period_month', month).limit(5000),
    // what each company owes Peace (its latest month with activity)
    meP.then((m) => owedToPeace(supabase, m)),
    // DSH-06: units, goods and courier per month for India (₹) and China (£)
    supabase.rpc('dashboard_by_origin', { p_months: 12, p_end: month }),
    // DSP-02/DSP-04/DSP-05: merchant fulfilled orders and units per day, every day entered, for the period switch (Custom included)
    supabase.from('daily_dispatch').select('day, orders, units, note').order('day').limit(5000),
    // DSH-04: each company's sales, last 12 months (typed in by an admin for now)
    supabase.from('company_sales').select('company_code, month, amount_gbp')
      .in('company_code', [...GROUP_COMPANIES]).gte('month', months12[0]).lte('month', months12[11]),
    // FX-01: the ₹/£ rate has dropped below what product margins were worked out on (admins)
    meP.then((m) => fxDropFlag(supabase, m)),
    meP.then((m) => monthRupeePayments(supabase, m, month)),
  ]);
  const companyOrder = byCompanyOrder(companies);

  const months = ((monthly ?? []) as { month: string; units: number; spend_inr: number; spend_gbp: number; missing_currency: number }[])
    .map((m) => ({ month: m.month, units: Number(m.units), inr: Number(m.spend_inr), gbp: Number(m.spend_gbp), missing: Number(m.missing_currency) }));
  const thisMonth = months.at(-1);
  const lastMonth = months.at(-2);
  const missingCurrency = months.reduce((s, m) => s + m.missing, 0);

  const daily = (dailyRows ?? []).map((r) => ({ date: r.rate_date as string, inrPerGbp: Number(r.inr_per_gbp), fetched: r.fetched_at as string }));
  const latestFx = latestRate(daily, today);
  const fetched = daily.find((d) => d.date === latestFx?.date)?.fetched;

  const critical = (flags ?? []).filter((f) => f.severity === 'critical').length;

  const byCompany = new Map<string, { inr: number; gbp: number; qty: number }>();
  for (const l of monthLines ?? []) {
    const c = byCompany.get(l.company_code) ?? { inr: 0, gbp: 0, qty: 0 };
    c.inr += Number(l.line_total_inr ?? 0); c.gbp += Number(l.line_total_gbp ?? 0); c.qty += l.qty;
    byCompany.set(l.company_code, c);
  }

  const companyOwed = new Map<string, number>();
  for (const r of owedRows ?? []) if (!companyOwed.has(r.company_code)) companyOwed.set(r.company_code, Number(r.closing_balance));

  const originData = Object.fromEntries(ORIGINS.map((o) => [o.code, originSeries((originRows ?? []) as any[], o.code, today)]));
  const salesTilesData = salesTiles((salesRows ?? []) as any[], companies, today, months12);
  // SAL-02: Caemora Group (all seven companies) above the company tiles
  const groupMonths = months12.map((m) => groupMonth((salesRows ?? []) as any[], m));
  const groupTotal = groupMonths.reduce((t, g) => t + (g.total ?? 0), 0);
  const groupMissing = groupMonths.filter((g) => !g.complete).length;

  return (
    <div className="space-y-6">

      {fxDrop?.message && (
        <Link href="/margins" className="block rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
          ▼ {fxDrop.message} See which products on Product margins →
        </Link>
      )}

      <FxCard latest={latestFx ? { date: latestFx.date, inrPerGbp: latestFx.inrPerGbp } : null} label={latestFx?.label ?? ''}
        updated={fetched ? new Date(fetched).toLocaleString('en-GB', { timeZone: UK_TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' UK time' : null}
        wise={wiseRow ? Number(wiseRow.inr_per_gbp) : null} wiseMonth={monthLabel(month)}
        wiseSource={wiseRow?.source ?? null} canFix={isAdmin(me)}
        wisePayments={wisePayments ? (wisePayments as any[]).map((p) => ({ id: p.id, amount: Number(p.amount), amount_gbp: Number(p.amount_gbp), paid_on: p.paid_on, reference: p.reference, vendor: p.vendors?.name ?? null })) : null}
        history={last30Days(daily, today).map(({ date, inrPerGbp }) => ({ date, inrPerGbp }))} />

      {/* DSH-04: sales, straight after the exchange rate */}
      <section className="card space-y-3">
        <SalesViewProvider>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">Sales, last 12 months</h2>
          <span className="text-xs text-slate-500">
            £, including VAT, all platforms · {monthLabel(months12[0])} to {monthLabel(months12[11])} (complete months, as on Sales)
            {' · '}<Link href="/sales" className="text-indigo-600 hover:underline dark:text-indigo-400">Open Sales</Link>
            {isSuperAdmin(me) && <> · <Link href="/sales/enter" className="text-indigo-600 hover:underline dark:text-indigo-400">Enter sales</Link></>}
          </span>
          <SalesViewSwitch />
        </div>
        <div className="rounded-lg border-2 border-slate-800 p-3 dark:border-slate-200">
          <div className="text-sm font-medium">{GROUP_NAME} <span className="font-normal text-slate-500">· all seven companies</span></div>
          <div className="text-3xl font-semibold tabular-nums">{money(groupTotal, 'GBP', 0)}</div>
          <div className={`text-xs ${groupMissing ? 'text-amber-600' : 'text-slate-500'}`}>{groupMissing === 0 ? 'Every company entered for all 12 months' : `${groupMissing} month${groupMissing === 1 ? '' : 's'} with companies not entered`}</div>
          <SalesBars name={GROUP_NAME} months={groupMonths.map((g) => ({ month: g.month, amount: g.total }))} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {salesTilesData.map((t) => (
            <div key={t.code} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-sm text-slate-500">{t.name}</div>
              <div className="text-2xl font-semibold tabular-nums">{money(t.total, 'GBP', 0)}</div>
              <div className="text-xs text-slate-500">{t.missing === 12 ? 'No months entered yet' : t.missing ? `${t.missing} month${t.missing === 1 ? '' : 's'} not entered` : 'All 12 months entered'}</div>
              <SalesBars name={t.name} months={t.months} />
            </div>
          ))}
        </div>
        </SalesViewProvider>
      </section>

      {/* DSP-02/DSP-04: merchant fulfilled orders and units dispatched */}
      <section className="card">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">Merchant fulfilled orders dispatched</h2>
          {me.role !== 'viewer' && <Link href="/dispatch" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">Enter today&apos;s dispatch</Link>}
        </div>
        <DispatchPanel rows={(dispatchRows ?? []) as any[]} today={today} />
      </section>

      {/* DSH-02: spend by currency, never added together or converted */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {([['INR', 'Spent (INR)', 'inr'], ['GBP', 'Spent (GBP)', 'gbp']] as const).map(([cur, title, key]) => (
          <div key={cur} className="card">
            <div className="text-sm text-slate-500">{title} · {monthLabel(month)}</div>
            <div className="text-2xl font-semibold tabular-nums">{money2(thisMonth?.[key] ?? 0, cur)}</div>
            <div className="text-xs text-slate-500">{lastMonth ? `${monthLabel(lastMonth.month)}: ${money2(lastMonth[key], cur)}` : ''}</div>
          </div>
        ))}
      </section>
      {missingCurrency > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {missingCurrency} purchase{missingCurrency === 1 ? '' : 's'} missing currency: not included in the totals.
        </p>
      )}

      {/* DSH-06 (replaces the combined DSH-01 chart): India in ₹ and China in £, each with units and cost per unit */}
      <OriginCharts series={originData} />

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Link href={issuesHref('warnings')} className="card"><div className="text-sm text-slate-500">Open warnings</div><div className="text-2xl font-semibold tabular-nums">{flags?.length ?? 0}</div></Link>
        <Link href={issuesHref('warnings', { severity: 'critical' })} className="card"><div className="text-sm text-slate-500">Critical</div><div className="text-2xl font-semibold tabular-nums text-red-600">{critical}</div></Link>
        <Link href="/shipments" className="card"><div className="text-sm text-slate-500">In transit</div><div className="text-2xl font-semibold tabular-nums">{inTransit ?? 0}</div></Link>
        <div className="card"><div className="text-sm text-slate-500">Units this month</div><div className="text-2xl font-semibold tabular-nums">{(thisMonth?.units ?? 0).toLocaleString('en-GB')}</div></div>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Purchases this month</h2>
        <table className="table">
          <thead><tr><th>Company</th><th className="num">Units</th><th className="num">₹</th><th className="num">£</th>{canViewMoney(me) && <th className="num">Owes Peace</th>}</tr></thead>
          <tbody>
            {[...byCompany.entries()].sort((a, b) => companyOrder(a[0], b[0])).map(([c, v]) => (
              <tr key={c}>
                <td>{c}</td><td className="num">{v.qty.toLocaleString('en-GB')}</td>
                <td className="num">{money(v.inr, 'INR')}</td><td className="num">{money(v.gbp, 'GBP')}</td>
                {canViewMoney(me) && <td className={`num ${(companyOwed.get(c) ?? 0) < 0 ? 'text-emerald-600' : ''}`}>{companyOwed.has(c) ? money(companyOwed.get(c), 'INR') : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

    </div>
  );
}

/** The month's status beside its name (settled or open). */
async function PeriodStatus({ month }: { month: string }) {
  const { data } = await (await createClient()).from('periods').select('status').eq('month', month).maybeSingle();
  return <> · {data?.status === 'settled' ? 'settled' : 'open'}</>;
}
