'use client';
import { useEffect, useState } from 'react';
import { SALES_PERIODS, type SalesPeriod, type SalesRow } from '@/lib/sales';
import { costSeries, costSummary, type CostCurrency, type CostRow } from '@/lib/costs';
import { CostChart } from './CostChart';

const gbpOnly = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;
const inrOnly = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const KEY = 'cims.costPeriod';

function Change({ v, label }: { v: number | null; label: string }) {
  if (v == null) return null;
  // for costs, going up is the warning colour
  return <div className={`text-xs ${v > 0 ? 'text-red-600' : v < 0 ? 'text-emerald-600' : 'text-slate-500'}`}>{v > 0 ? '+' : ''}{v}% {label}</div>;
}

/** OPX-03: the period switch (as on Sales), totals with comparisons and % of sales, the chart, and the breakdowns. */
export function CostPanel({ rows, sales, today, companies }: { rows: CostRow[]; sales: SalesRow[]; today: string; companies: Record<string, string> }) {
  const [period, setPeriod] = useState<SalesPeriod>('12m');
  const [currency, setCurrency] = useState<CostCurrency>('GBP');   // OPX-04 AC3
  const gbp = currency === 'INR' ? inrOnly : gbpOnly;
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v && SALES_PERIODS.some((p) => p.key === v)) setPeriod(v as SalesPeriod); } catch {} }, []);
  const choose = (p: SalesPeriod) => { setPeriod(p); try { localStorage.setItem(KEY, p); } catch {} };
  const s = costSummary(rows, sales, period, today, currency);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="tablist" aria-label="Period" className="flex flex-wrap gap-1">
        {SALES_PERIODS.map((p) => (
          <button key={p.key} role="tab" aria-selected={period === p.key} onClick={() => choose(p.key)}
            className={`rounded-full px-3 py-1 text-sm ${period === p.key ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{p.label}</button>
        ))}
      </div>
      <div role="tablist" aria-label="Currency" className="flex gap-1">
        {(['GBP', 'INR'] as const).map((c) => (
          <button key={c} role="tab" aria-selected={currency === c} onClick={() => setCurrency(c)}
            className={`rounded-full px-3 py-1 text-sm ${currency === c ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{c === 'GBP' ? '£' : '₹'}</button>
        ))}
      </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border-2 border-slate-800 p-3 sm:col-span-2 dark:border-slate-200">
          <div className="text-sm font-medium">Total operating cost</div>
          <div className="text-3xl font-semibold tabular-nums">{gbp(s.total)}</div>
          <div className="text-sm text-slate-500 tabular-nums">{currency === 'INR' ? gbpOnly(s.totalGbp) : inrOnly(s.totalInr)}</div>
          <Change v={s.changePrev} label="on the period before" />
          <Change v={s.changeLastYear} label="on the same months last year" />
        </div>
        <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"><div className="text-xs text-slate-500">Salaries</div><div className="text-xl font-semibold tabular-nums">{gbp(s.salaries)}</div>
          <div className="text-xs text-slate-500">All other costs {gbp(s.other)}</div></div>
        <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"><div className="text-xs text-slate-500">As a % of Caemora Group sales</div>
          <div className="text-xl font-semibold tabular-nums">{s.pctOfSales == null ? '—' : `${s.pctOfSales}%`}</div>
          <div className="text-xs text-slate-500">{s.sales > 0 ? `of ${gbpOnly(s.sales)} sales (Sales tab)` : 'no sales entered for these months'}</div></div>
      </div>
      <CostChart data={costSeries(rows, s.period, currency)} showLastYear={!!s.period.lastYear} currency={currency} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div>
          <h3 className="mb-2 text-sm font-medium">By category</h3>
          <ul className="space-y-1.5 text-sm">
            {s.byCategory.map((c) => (
              <li key={c.code}>
                <div className="flex justify-between gap-2"><span>{c.label}</span><span className="tabular-nums">{gbp(c.total)} <span className="text-xs text-slate-500">{c.share}%</span></span></div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-1.5 rounded-full" style={{ width: `${c.share}%`, background: 'var(--series-1)' }} /></div>
              </li>
            ))}
            {!s.byCategory.length && <li className="text-slate-500">Nothing entered.</li>}
          </ul>
        </div>
        <div className="overflow-x-auto">
          <h3 className="mb-2 text-sm font-medium">Salaries by colleague</h3>
          <table className="table"><thead><tr><th>Colleague</th><th>Company</th><th className="num">Total</th><th className="num">Months</th></tr></thead>
            <tbody>{s.byColleague.map((c) => <tr key={c.id}><td>{c.name}</td><td className="text-xs">{companies[c.company] ?? c.company}</td><td className="num">{gbp(c.total)}</td><td className="num">{c.months}</td></tr>)}
              {!s.byColleague.length && <tr><td colSpan={4} className="text-slate-500">No salaries entered.</td></tr>}</tbody></table>
        </div>
        <div className="overflow-x-auto">
          <h3 className="mb-2 text-sm font-medium">By company</h3>
          <table className="table"><thead><tr><th>Company</th><th className="num">Costs</th><th className="num">Sales</th><th className="num">% of sales</th></tr></thead>
            <tbody>{s.byCompany.map((c) => <tr key={c.code}><td>{companies[c.code] ?? c.code}</td><td className="num">{gbp(c.total)}</td><td className="num">{c.sales ? gbpOnly(c.sales) : '—'}</td><td className="num">{c.pctOfSales == null ? '—' : `${c.pctOfSales}%`}</td></tr>)}
              {!s.byCompany.length && <tr><td colSpan={4} className="text-slate-500">Nothing entered.</td></tr>}</tbody></table>
        </div>
      </div>
    </div>
  );
}
