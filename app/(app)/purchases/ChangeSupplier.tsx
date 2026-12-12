'use client';
import { useActionState, useState } from 'react';
import { changeBoxSupplier } from './actions';

/** PUR-12 AC2: change the supplier of every product in this box. */
export function ChangeSupplier({ lineIds, vendors, current }: { lineIds: number[]; vendors: { id: number; name: string }[]; current: number | null }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState(changeBoxSupplier, null);
  if (!open) return <button type="button" className="text-xs text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setOpen(true)}>Change supplier</button>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 text-xs">
      <input type="hidden" name="line_ids" value={lineIds.join(',')} />
      <select name="vendor_id" defaultValue={current ?? ''} className="input w-56 py-1 text-xs" aria-label="Supplier">
        <option value="">Choose the supplier…</option>
        {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <button className="btn-ghost border border-slate-300 py-1 dark:border-slate-700" disabled={pending}>Save for all {lineIds.length} product{lineIds.length === 1 ? '' : 's'}</button>
      <button type="button" className="btn-ghost py-1" onClick={() => setOpen(false)}>Cancel</button>
      {s?.error && <span className="text-red-600">{s.error}</span>}
      {s?.ok && <span className="text-emerald-600">{s.status}</span>}
    </form>
  );
}
