'use client';
import { createContext, useContext, useEffect, useState } from 'react';

// DSH-08: the dashboard's sales tiles as bars or a line (one switch for all of them; Line first, remembered on this device).
export type SalesView = 'line' | 'bars';
const Ctx = createContext<{ view: SalesView; set: (v: SalesView) => void }>({ view: 'line', set: () => {} });
const KEY = 'cims.salesTilesView';

export function SalesViewProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<SalesView>('line');
  useEffect(() => { try { const v = localStorage.getItem(KEY); if (v === 'bars' || v === 'line') setView(v); } catch {} }, []);
  const set = (v: SalesView) => { setView(v); try { localStorage.setItem(KEY, v); } catch {} };
  return <Ctx.Provider value={{ view, set }}>{children}</Ctx.Provider>;
}

export const useSalesView = () => useContext(Ctx).view;

export function SalesViewSwitch() {
  const { view, set } = useContext(Ctx);
  const btn = (v: SalesView, label: string) => (
    <button type="button" role="tab" aria-selected={view === v} onClick={() => set(v)}
      className={`rounded-full px-2.5 py-0.5 text-xs ${view === v ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</button>
  );
  return <div role="tablist" aria-label="Chart type" className="flex gap-1">{btn('line', 'Line')}{btn('bars', 'Bars')}</div>;
}
