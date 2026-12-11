'use client';
import { useEffect, useState } from 'react';
import { DISPATCH_COMPANIES, DISPATCH_COMPANY_NAMES, companyDispatchRows, dayBreakdown, type CompanyDispatchRow, DISPATCH_PERIODS, dispatchSeries, periodRange, periodTotals, validateCustomPeriod, type CustomPeriod, type DispatchPeriod, type DispatchRow } from '@/lib/dispatch';
import { DispatchChart } from './DispatchChart';

const n0 = (v: number) => v.toLocaleString('en-GB');
const KEY = 'cims.dispatchPeriod';
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

type Entry = DispatchRow & { id?: number; entered_by_name?: string | null; updated_by_name?: string | null; updated_at?: string | null };

function Change({ v }: { v: number | null }) {
  if (v == null) return <span className="text-xs text-slate-500">nothing to compare with</span>;
  return <span className={`text-xs ${v > 0 ? 'text-emerald-600' : v < 0 ? 'text-red-600' : 'text-slate-500'}`}>{v > 0 ? '+' : ''}{v}% on the period before</span>;
}

/** DSP-04/DSP-05: the period switch (Custom with From and To), the totals compared with the period before, the chart,
 *  and on Daily dispatch the past dispatches for the same period (showEntries). */
export function DispatchPanel({ rows: allRows, today, showEntries = false, byCompany }: { rows: Entry[]; today: string; showEntries?: boolean; byCompany?: CompanyDispatchRow[] }) {
  // DSP-07: on Daily dispatch the chart can show one company; the dashboard (no byCompany) is always all companies together
  const [company, setCompany] = useState('');
  const rows: Entry[] = byCompany && company ? companyDispatchRows(byCompany, company) : allRows;
  const [period, setPeriod] = useState<DispatchPeriod>('30d');
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  // remember the last choice on this device
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v && DISPATCH_PERIODS.some((p) => p.key === v)) setPeriod(v as DispatchPeriod); } catch {} }, []);
  const choose = (p: DispatchPeriod) => { setPeriod(p); try { localStorage.setItem(KEY, p); } catch {} };
  const err = period === 'custom' ? validateCustomPeriod(from, to, today) : null;
  // while the custom dates are not right yet, keep showing the last good choice (the last 30 days)
  const p: DispatchPeriod = err ? '30d' : period;
  const custom: CustomPeriod | undefined = period === 'custom' && !err ? { from, to } : undefined;
  const t = periodTotals(rows, today, p, custom);
  const range = periodRange(p, today, custom);
  const entries = rows.filter((r) => r.day.slice(0, 10) >= range.from && r.day.slice(0, 10) <= range.to)
    .sort((a, b) => b.day.localeCompare(a.day));
  return (
    <div className="space-y-3">
      {byCompany && (
        <label className="flex items-center gap-2 text-sm"><span className="text-slate-500">Show</span>
          <select value={company} onChange={(e) => setCompany(e.target.value)} className="input w-48">
            <option value="">All companies</option>
            {DISPATCH_COMPANIES.map((c) => <option key={c} value={c}>{DISPATCH_COMPANY_NAMES[c]}</option>)}
          </select>
        </label>
      )}
      <div role="tablist" aria-label="Period" className="flex flex-wrap gap-1">
        {DISPATCH_PERIODS.map((x) => (
          <button key={x.key} role="tab" aria-selected={period === x.key} onClick={() => choose(x.key)}
            className={`rounded-full px-3 py-1 text-sm ${period === x.key ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{x.label}</button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="flex flex-wrap items-end gap-2">
          <label><span className="label text-xs">From</span><input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className="input w-40" /></label>
          <label><span className="label text-xs">To</span><input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className="input w-40" /></label>
          {err ? <span className="pb-2 text-sm text-red-600">{err}</span>
            : <span className="pb-2 text-xs text-slate-500">{dayLabel(range.from)} to {dayLabel(range.to)} · compared with {dayLabel(range.prevFrom)} to {dayLabel(range.prevTo)}</span>}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><div className="text-xs text-slate-500">Orders</div><div className="text-xl font-semibold tabular-nums">{n0(t.orders)}</div><Change v={t.change.orders} /></div>
        <div><div className="text-xs text-slate-500">Units</div><div className="text-xl font-semibold tabular-nums">{n0(t.units)}</div><Change v={t.change.units} /></div>
        <div><div className="text-xs text-slate-500">Units per order</div><div className="text-xl font-semibold tabular-nums">{t.unitsPerOrder == null ? '—' : t.unitsPerOrder.toFixed(2)}</div>
          <span className="text-xs text-slate-500">{t.prev.unitsPerOrder == null ? `${t.daysEntered} days entered` : `${t.prev.unitsPerOrder.toFixed(2)} the period before`}</span></div>
      </div>
      <DispatchChart data={dispatchSeries(rows, today, p, custom)} bucket={range.bucket} />
      {showEntries && (
        <div className="overflow-x-auto border-t border-slate-200 pt-3 dark:border-slate-800">
          <h3 className="mb-2 text-sm font-medium">Past dispatches{company ? ` · ${DISPATCH_COMPANY_NAMES[company]}` : ''} · {entries.length} day{entries.length === 1 ? '' : 's'} entered in this period</h3>
          <div className="max-h-96 overflow-y-auto">
            <table className="table">
              <thead><tr><th>Day</th><th className="num">Orders</th><th className="num">Units</th>{byCompany && !company && <th>By company</th>}<th>Note</th><th>Entered by</th><th>Corrected</th></tr></thead>
              <tbody>
                {entries.map((r) => (
                  <tr key={r.day}><td className="whitespace-nowrap">{dayLabel(r.day.slice(0, 10))}</td><td className="num font-medium">{n0(Number(r.orders))}</td><td className="num">{r.units == null ? '—' : n0(Number(r.units))}</td>
                    {byCompany && !company && <td className="text-xs text-slate-500">{dayBreakdown(byCompany, r.day.slice(0, 10)) || 'one total (before per company)'}</td>}<td className="text-sm">{r.note ?? ''}</td><td className="text-xs">{r.entered_by_name ?? '—'}</td>
                    <td className="text-xs">{r.updated_by_name && r.updated_at ? `${r.updated_by_name}, ${new Date(r.updated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })}` : ''}</td></tr>
                ))}
                {!entries.length && <tr><td colSpan={7} className="py-6 text-center text-slate-500">Nothing entered in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
