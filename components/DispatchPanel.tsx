'use client';
import { useEffect, useState } from 'react';
import { DISPATCH_PERIODS, dispatchSeries, periodRange, periodTotals, type DispatchPeriod, type DispatchRow } from '@/lib/dispatch';
import { DispatchChart } from './DispatchChart';

const n0 = (v: number) => v.toLocaleString('en-GB');
const KEY = 'cims.dispatchPeriod';

function Change({ v }: { v: number | null }) {
  if (v == null) return <span className="text-xs text-slate-500">nothing to compare with</span>;
  return <span className={`text-xs ${v > 0 ? 'text-emerald-600' : v < 0 ? 'text-red-600' : 'text-slate-500'}`}>{v > 0 ? '+' : ''}{v}% on the period before</span>;
}

/** DSP-04: the period switch, the totals compared with the period before, and the chart. */
export function DispatchPanel({ rows, today }: { rows: DispatchRow[]; today: string }) {
  const [period, setPeriod] = useState<DispatchPeriod>('30d');
  // remember the last choice on this device
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v && DISPATCH_PERIODS.some((p) => p.key === v)) setPeriod(v as DispatchPeriod); } catch {} }, []);
  const choose = (p: DispatchPeriod) => { setPeriod(p); try { localStorage.setItem(KEY, p); } catch {} };
  const t = periodTotals(rows, today, period);
  const { bucket } = periodRange(period, today);
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Period" className="flex flex-wrap gap-1">
        {DISPATCH_PERIODS.map((p) => (
          <button key={p.key} role="tab" aria-selected={period === p.key} onClick={() => choose(p.key)}
            className={`rounded-full px-3 py-1 text-sm ${period === p.key ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{p.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><div className="text-xs text-slate-500">Orders</div><div className="text-xl font-semibold tabular-nums">{n0(t.orders)}</div><Change v={t.change.orders} /></div>
        <div><div className="text-xs text-slate-500">Units</div><div className="text-xl font-semibold tabular-nums">{n0(t.units)}</div><Change v={t.change.units} /></div>
        <div><div className="text-xs text-slate-500">Units per order</div><div className="text-xl font-semibold tabular-nums">{t.unitsPerOrder == null ? '—' : t.unitsPerOrder.toFixed(2)}</div>
          <span className="text-xs text-slate-500">{t.prev.unitsPerOrder == null ? `${t.daysEntered} days entered` : `${t.prev.unitsPerOrder.toFixed(2)} the period before`}</span></div>
      </div>
      <DispatchChart data={dispatchSeries(rows, today, period)} bucket={bucket} />
    </div>
  );
}
