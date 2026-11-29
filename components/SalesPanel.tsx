'use client';
import { useEffect, useState } from 'react';
import { GROUP_NAME, SALES_PERIODS, periodSummary, salesSeries, type SalesPeriod, type SalesRow } from '@/lib/sales';
import { COMPANY_COLOUR, SalesChart } from './SalesChart';

const gbp = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;
const KEY = 'cims.salesPeriod';

function Change({ v, label }: { v: number | null; label: string }) {
  if (v == null) return null;
  return <div className={`text-xs ${v > 0 ? 'text-emerald-600' : v < 0 ? 'text-red-600' : 'text-slate-500'}`}>{v > 0 ? '+' : ''}{v}% {label}</div>;
}

/** SAL-03: the period switch, the Group and company totals with their comparisons, and the chart. */
export function SalesPanel({ rows, today, names }: { rows: SalesRow[]; today: string; names: Record<string, string> }) {
  const [period, setPeriod] = useState<SalesPeriod>('12m');
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v && SALES_PERIODS.some((p) => p.key === v)) setPeriod(v as SalesPeriod); } catch {} }, []);
  const choose = (p: SalesPeriod) => { setPeriod(p); try { localStorage.setItem(KEY, p); } catch {} };
  const s = periodSummary(rows, period, today);
  const prevLabel = 'on the period before', lyLabel = 'on the same months last year';
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Period" className="flex flex-wrap gap-1">
        {SALES_PERIODS.map((p) => (
          <button key={p.key} role="tab" aria-selected={period === p.key} onClick={() => choose(p.key)}
            className={`rounded-full px-3 py-1 text-sm ${period === p.key ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{p.label}</button>
        ))}
      </div>
      <div className="rounded-lg border-2 border-slate-800 p-4 dark:border-slate-200">
        <div className="text-sm font-medium">{GROUP_NAME}</div>
        <div className="text-3xl font-semibold tabular-nums">{gbp(s.group.total)}</div>
        <Change v={s.group.changePrev} label={prevLabel} />
        <Change v={s.group.changeLastYear} label={lyLabel} />
        <div className={`text-xs ${s.group.entered < s.group.expected ? 'text-amber-600' : 'text-slate-500'}`}>
          {s.group.entered} of {s.group.expected} company-months entered · all seven companies together
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {s.companies.map((c) => (
          <div key={c.code} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-sm text-slate-500"><span className="inline-block h-2 w-2 rounded-full" style={{ background: COMPANY_COLOUR[c.code] }} />{names[c.code] ?? c.code}</div>
            <div className="text-xl font-semibold tabular-nums">{gbp(c.total)}</div>
            <Change v={c.changePrev} label={prevLabel} />
            <Change v={c.changeLastYear} label={lyLabel} />
            {c.entered < c.expected && <div className="text-xs text-amber-600">{c.expected - c.entered} month{c.expected - c.entered === 1 ? '' : 's'} not entered</div>}
          </div>
        ))}
      </div>
      <SalesChart data={salesSeries(rows, s.period)} names={names} showLastYear={!!s.period.lastYear} />
    </div>
  );
}
