'use client';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { SUPPLIER_COUNTRIES, SUPPLIER_KINDS, type SupplierInput } from '@/lib/suppliers';
import { createSupplier, updateSupplier, type NewSupplier } from './actions';

const blank: SupplierInput = { name: '', kind: 'supplier', country: 'IN', default_currency: 'INR', aliases: '', notes: '' };

function Fields({ v, set, compact }: { v: SupplierInput; set: (v: SupplierInput) => void; compact?: boolean }) {
  return (
    <div className={`grid gap-2 ${compact ? 'sm:grid-cols-4' : 'sm:grid-cols-3 lg:grid-cols-6'}`}>
      <label className={compact ? 'sm:col-span-2' : 'lg:col-span-2'}><span className="label text-xs">Name *</span><input className="input" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /></label>
      <label><span className="label text-xs">Type</span>
        <select className="input" value={v.kind} onChange={(e) => set({ ...v, kind: e.target.value })}>{SUPPLIER_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
      <label><span className="label text-xs">Country</span>
        <select className="input" value={v.country} onChange={(e) => set({ ...v, country: e.target.value, default_currency: e.target.value === 'IN' ? 'INR' : 'GBP' })}>
          {SUPPLIER_COUNTRIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          {v.country && !SUPPLIER_COUNTRIES.some((c) => c.key === v.country) && <option value={v.country}>{v.country}</option>}
        </select></label>
      <label><span className="label text-xs">Invoices in</span>
        <select className="input" value={v.default_currency} onChange={(e) => set({ ...v, default_currency: e.target.value })}><option value="INR">₹ rupees</option><option value="GBP">£ pounds</option></select></label>
      {!compact && <label><span className="label text-xs">Other names on invoices</span><input className="input" value={v.aliases} onChange={(e) => set({ ...v, aliases: e.target.value })} placeholder="comma-separated" /></label>}
      {!compact && <label className="sm:col-span-3 lg:col-span-6"><span className="label text-xs">Notes</span><input className="input" value={v.notes} onChange={(e) => set({ ...v, notes: e.target.value })} /></label>}
    </div>
  );
}

/** SUP-12 AC1: add a supplier (Suppliers page, or New purchase → + New supplier). */
export function NewSupplierForm({ compact, onAdded, onCancel }: { compact?: boolean; onAdded?: (s: NewSupplier) => void; onCancel?: () => void }) {
  const [v, setV] = useState(blank);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Fields v={v} set={setV} compact={compact} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => {
          const r = await createSupplier(v); setS(r);
          if (r.ok && r.supplier) { setV(blank); onAdded?.(r.supplier); }
        })}>{pending ? 'Adding…' : 'Add supplier'}</button>
        {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
      </div>
    </div>
  );
}

/** SUP-12 AC3: an admin edits a supplier or switches it off (never deleted: its purchases keep it). */
export function EditSupplier({ id, initial, active }: { id: number; initial: SupplierInput; active: boolean }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [on, setOn] = useState(active);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setOpen(true)}>Edit</button>;
  return (
    <div className="mt-2 space-y-2">
      <Fields v={v} set={setV} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Active (shown on New purchase)</label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => setS(await updateSupplier(id, { ...v, active: on })))}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
      </div>
    </div>
  );
}
