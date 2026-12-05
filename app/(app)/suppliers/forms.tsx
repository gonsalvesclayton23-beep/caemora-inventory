'use client';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { SUPPLIER_COUNTRIES, SUPPLIER_KINDS, type SupplierInput } from '@/lib/suppliers';
import { createSupplier, updateSupplier, type NewSupplier } from './actions';

const blank: SupplierInput = { name: '', kind: 'supplier', country: 'IN', default_currency: 'INR', aliases: '', notes: '' };
export type CourierOption = { id: number; name: string };

function Text({ v, set, k, label, span, placeholder, type }: { v: SupplierInput; set: (v: SupplierInput) => void; k: keyof SupplierInput; label: string; span?: string; placeholder?: string; type?: string }) {
  return (
    <label className={span}><span className="label text-xs">{label}</span>
      <input className="input" type={type} value={(v[k] as string | undefined) ?? ''} placeholder={placeholder} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>
  );
}

function Fields({ v, set, compact, couriers = [] }: { v: SupplierInput; set: (v: SupplierInput) => void; compact?: boolean; couriers?: CourierOption[] }) {
  return (
    <div className="space-y-3">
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
        {!compact && <Text v={v} set={set} k="aliases" label="Other names on invoices" placeholder="comma-separated" />}
      </div>
      {!compact && (
        <>
          {/* SUP-13 AC2: who they are and how to reach them */}
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Text v={v} set={set} k="contact_name" label="Contact person" />
            <Text v={v} set={set} k="phone" label="Phone" />
            <Text v={v} set={set} k="email" label="Email" type="email" />
            <Text v={v} set={set} k="website" label="Website" />
            <Text v={v} set={set} k="tax_no" label="GST / VAT number" />
            <Text v={v} set={set} k="company_no" label="Company number" />
            <Text v={v} set={set} k="address" label="Address" span="sm:col-span-2 lg:col-span-3" />
            <Text v={v} set={set} k="city" label="City" />
            <Text v={v} set={set} k="postcode" label="Postcode / PIN" />
          </div>
          {/* SUP-13 AC2: what they do and how they work */}
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Text v={v} set={set} k="specialities" label="Specialises in" span="sm:col-span-3 lg:col-span-2" placeholder="e.g. antacids, oral care" />
            <Text v={v} set={set} k="lead_time_days" label="Lead time (days)" type="number" />
            <Text v={v} set={set} k="payment_terms" label="Payment terms" placeholder="e.g. 50% advance" />
            <Text v={v} set={set} k="min_order" label="Minimum order" placeholder="e.g. 500 units" />
            <label><span className="label text-xs">Courier they use</span>
              <select className="input" value={v.courier_vendor_id ?? ''} onChange={(e) => set({ ...v, courier_vendor_id: e.target.value })}>
                <option value="">—</option>{couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <Text v={v} set={set} k="notes" label="Notes" span="sm:col-span-3 lg:col-span-6" />
          </div>
        </>
      )}
    </div>
  );
}

/** SUP-12 AC1 / SUP-13 AC2: add a supplier (Suppliers page with all its details, or New purchase → + New supplier, short). */
export function NewSupplierForm({ compact, onAdded, onCancel, couriers }: { compact?: boolean; onAdded?: (s: NewSupplier) => void; onCancel?: () => void; couriers?: CourierOption[] }) {
  const [v, setV] = useState(blank);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Fields v={v} set={setV} compact={compact} couriers={couriers} />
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

/** SUP-12 AC3 / SUP-13 AC6: an admin edits a supplier or switches it off (never deleted: its purchases keep it). */
export function EditSupplier({ id, initial, active, couriers }: { id: number; initial: SupplierInput; active: boolean; couriers?: CourierOption[] }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [on, setOn] = useState(active);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>Edit details</button>;
  return (
    <div className="card mt-2 space-y-2">
      <Fields v={v} set={setV} couriers={couriers?.filter((c) => c.id !== id)} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Active (shown on New purchase)</label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={() => start(async () => setS(await updateSupplier(id, { ...v, active: on })))}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Close</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
      </div>
    </div>
  );
}
