'use client';
import { useState } from 'react';
import { costSeries, type CostRow } from '@/lib/costs';
import { CostChart } from './CostChart';

const back = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };

/** OPX-04 AC2: on Enter costs: the monthly totals for the 12 months up to the month being entered (shaded), in £ or ₹. */
export function CostTrend({ rows, month }: { rows: CostRow[]; month: string }) {
  const [currency, setCurrency] = useState<'GBP' | 'INR'>('GBP');
  const months = Array.from({ length: 12 }, (_, i) => back(month, 11 - i));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">Monthly operating cost, last 12 months</h2>
        <div role="tablist" aria-label="Currency" className="flex gap-1">
          {(['GBP', 'INR'] as const).map((c) => (
            <button key={c} type="button" role="tab" aria-selected={currency === c} onClick={() => setCurrency(c)}
              className={`rounded-full px-3 py-1 text-sm ${currency === c ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{c === 'GBP' ? '£ pounds' : '₹ rupees'}</button>
          ))}
        </div>
      </div>
      <CostChart data={costSeries(rows, { months }, currency)} showLastYear={false} currency={currency} highlight={month} />
    </div>
  );
}
