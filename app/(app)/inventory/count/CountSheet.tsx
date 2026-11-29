'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { stockText, validateCount, type InventoryRow } from '@/lib/inventory';
import { saveCount } from '../actions';

/** INV-02: one empty box per product; the date can change; "Counted by" is the person signed in and can't. */
export function CountSheet({ rows, today, me }: { rows: (InventoryRow & { product_id: number })[]; today: string; me: string }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(saveCount, null);
  const [q, setQ] = useState('');
  const [bad, setBad] = useState<Record<number, string | null>>({});
  const shown = rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <form action={action} className="space-y-4">
      <div className="card grid gap-3 sm:grid-cols-3">
        <label><span className="label">Date of the count</span><input type="date" name="counted_on" defaultValue={today} className="input" required /></label>
        <label><span className="label">Counted by</span><input value={me} readOnly className="input bg-slate-100 dark:bg-slate-800" aria-readonly /></label>
        <label><span className="label">Find a product</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to filter…" className="input" /></label>
        <p className="text-xs text-slate-500 sm:col-span-3">Enter the units you count. Leave a box empty for any product not counted this time: it keeps its stock.</p>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Product</th><th className="num">Expected</th><th className="num">Counted</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product_id} className={shown.includes(r) ? '' : 'hidden'}>
                <td>{r.name}</td>
                <td className="num text-slate-500">{stockText(r)}</td>
                <td className="num">
                  <input name={`q:${r.product_id}`} inputMode="numeric" className={`input w-24 text-right ${bad[r.product_id] ? 'border-red-500' : ''}`}
                    onChange={(e) => setBad((b) => ({ ...b, [r.product_id]: validateCount(e.target.value) }))} aria-label={`${r.name}: units counted`} />
                  {bad[r.product_id] && <div className="text-xs text-red-600">{bad[r.product_id]}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending || Object.values(bad).some(Boolean)}>{pending ? 'Saving…' : 'Save count'}</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}
      </div>
    </form>
  );
}
