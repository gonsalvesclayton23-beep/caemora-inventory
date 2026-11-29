'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { validateOrders, validateUnits } from '@/lib/dispatch';
import { saveDispatch } from './actions';

export function DispatchForm({ today, existing }: { today: string; existing: Record<string, { orders: number; units: number | null; note: string | null }> }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(saveDispatch, null);
  const [day, setDay] = useState(today);
  const [orders, setOrders] = useState(existing[today] ? String(existing[today].orders) : '');
  const [units, setUnits] = useState(existing[today]?.units != null ? String(existing[today].units) : '');
  const [note, setNote] = useState(existing[today]?.note ?? '');
  const err = orders === '' ? null : validateOrders(orders);
  const uErr = units === '' ? null : validateUnits(units, orders);
  const pick = (d: string) => {
    setDay(d); setOrders(existing[d] ? String(existing[d].orders) : '');
    setUnits(existing[d]?.units != null ? String(existing[d].units) : ''); setNote(existing[d]?.note ?? '');
  };
  return (
    <form action={action} className="card grid gap-3 sm:grid-cols-[10rem_11rem_10rem_1fr_auto] sm:items-end">
      <label><span className="label">Day</span><input type="date" name="day" value={day} max={today} onChange={(e) => pick(e.target.value)} className="input" required /></label>
      <label><span className="label">Merchant fulfilled orders dispatched</span>
        <input name="orders" value={orders} onChange={(e) => setOrders(e.target.value)} inputMode="numeric" className={`input text-right text-lg ${err ? 'border-red-500' : ''}`} required />
      </label>
      <label><span className="label">Units in those orders</span>
        <input name="units" value={units} onChange={(e) => setUnits(e.target.value)} inputMode="numeric" className={`input text-right text-lg ${uErr ? 'border-red-500' : ''}`} required />
      </label>
      <label><span className="label">Note (anything that went wrong)</span><input name="note" value={note} onChange={(e) => setNote(e.target.value)} className="input" placeholder="e.g. printer down, 12 sent next day" /></label>
      <button className="btn" disabled={pending || !!err || !!uErr}>{pending ? 'Saving…' : existing[day] ? 'Correct' : 'Save'}</button>
      <div className="text-sm sm:col-span-5">
        {err && <span className="text-red-600">{err}</span>}
        {!err && uErr && <span className="text-red-600">{uErr}</span>}
        {s?.error && <span className="text-red-600">{s.error}</span>}
        {s?.ok && <span className="text-emerald-600">{s.status}</span>}
        {existing[day] && !s && <span className="text-slate-500">This day is already entered ({existing[day].orders} orders{existing[day].units != null ? `, ${existing[day].units} units` : ', no units yet'}); saving corrects it.</span>}
      </div>
    </form>
  );
}
