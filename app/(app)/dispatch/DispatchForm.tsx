'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { DISPATCH_COMPANIES, DISPATCH_COMPANY_NAMES, parseCompanyDispatch } from '@/lib/dispatch';
import { saveDispatch } from './actions';

export type ExistingDay = { orders: number; units: number | null; note: string | null; companies: Record<string, { orders: number; units: number }> };
type Figures = Record<string, { orders: string; units: string }>;

const figuresFor = (d?: ExistingDay): Figures =>
  Object.fromEntries(DISPATCH_COMPANIES.map((c) => [c, { orders: d?.companies[c] ? String(d.companies[c].orders) : '', units: d?.companies[c] ? String(d.companies[c].units) : '' }]));

/** DSP-06: Merchant fulfilled orders and units entered per company for a day; the total is added up as you type. */
export function DispatchForm({ today, existing }: { today: string; existing: Record<string, ExistingDay> }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(saveDispatch, null);
  const [day, setDay] = useState(today);
  const [fig, setFig] = useState<Figures>(figuresFor(existing[today]));
  const [note, setNote] = useState(existing[today]?.note ?? '');
  const pick = (d: string) => { setDay(d); setFig(figuresFor(existing[d])); setNote(existing[d]?.note ?? ''); };
  const set = (c: string, k: 'orders' | 'units', v: string) => setFig({ ...fig, [c]: { ...fig[c], [k]: v } });
  const entries = DISPATCH_COMPANIES.map((c) => ({ company_code: c, ...fig[c] }));
  const anyTyped = entries.some((x) => x.orders.trim() !== '' || x.units.trim() !== '');
  const parsed = parseCompanyDispatch(entries);
  const err = anyTyped ? parsed.error : null;
  const ex = existing[day];
  const totalOnly = ex && !Object.keys(ex.companies).length;
  return (
    <form action={action} className="card space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label><span className="label">Day</span><input type="date" name="day" value={day} max={today} onChange={(e) => pick(e.target.value)} className="input w-44" required /></label>
        <label className="min-w-[16rem] flex-1"><span className="label">Note (anything that went wrong)</span><input name="note" value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="e.g. printer down, 12 sent next day" /></label>
      </div>
      <div className="overflow-x-auto">
        <table className="table max-w-xl">
          <thead><tr><th>Company</th><th className="num">Merchant fulfilled orders dispatched</th><th className="num">Units in those orders</th></tr></thead>
          <tbody>
            {DISPATCH_COMPANIES.map((c) => (
              <tr key={c}>
                <td className="font-medium">{DISPATCH_COMPANY_NAMES[c]}</td>
                <td className="num"><input name={`orders_${c}`} value={fig[c].orders} onChange={(e) => set(c, 'orders', e.target.value)} inputMode="numeric" className="input text-right" style={{ width: '7rem' }} aria-label={`${DISPATCH_COMPANY_NAMES[c]} orders`} /></td>
                <td className="num"><input name={`units_${c}`} value={fig[c].units} onChange={(e) => set(c, 'units', e.target.value)} inputMode="numeric" className="input text-right" style={{ width: '7rem' }} aria-label={`${DISPATCH_COMPANY_NAMES[c]} units`} /></td>
              </tr>
            ))}
            <tr className="border-t-2 font-semibold"><td>All companies</td><td className="num">{parsed.error ? '—' : parsed.total.orders}</td><td className="num">{parsed.error ? '—' : parsed.total.units}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button className="btn" disabled={pending || !!err || !anyTyped}>{pending ? 'Saving…' : ex ? 'Correct' : 'Save'}</button>
        <span className="text-xs text-slate-500">Leave a company blank if it had nothing to dispatch that day (or enter 0).</span>
        {err && <span className="text-red-600">{err}</span>}
        {s?.error && <span className="text-red-600">{s.error}</span>}
        {s?.ok && <span className="text-emerald-600">{s.status}</span>}
        {ex && !s && (totalOnly
          ? <span className="text-amber-700 dark:text-amber-400">This day was entered as one total ({ex.orders} orders{ex.units != null ? `, ${ex.units} units` : ''}) before figures were kept per company; entering the companies replaces it.</span>
          : <span className="text-slate-500">This day is already entered ({ex.orders} orders{ex.units != null ? `, ${ex.units} units` : ''}); saving corrects it.</span>)}
      </div>
    </form>
  );
}
