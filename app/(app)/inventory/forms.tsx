'use client';
import { useActionState } from 'react';
import type { Result } from '@/lib/data';
import { COUNT_DAYS } from '@/lib/inventory';
import { correctCount, markOrdered, saveCountDay, setOwner, setReorder } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;
const ghost = 'btn-ghost border border-slate-300 dark:border-slate-700';

export function ReorderForm({ product, level, qty }: { product: number; level: number | null; qty: number | null }) {
  const [s, action, pending] = useActionState(setReorder, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="product" value={product} />
      <label><span className="label text-xs">Reorder level (units)</span><input name="level" defaultValue={level ?? ''} inputMode="numeric" className="input w-32 text-right" placeholder="none" /></label>
      <label><span className="label text-xs">Reorder quantity</span><input name="qty" defaultValue={qty ?? ''} inputMode="numeric" className="input w-32 text-right" placeholder="none" /></label>
      <button className={ghost} disabled={pending}>Save</button><Msg s={s} />
    </form>
  );
}

/** INV-10: the reorder level and quantity, set straight from a row of the Inventory list (admin). */
export function ReorderCell({ product, level, qty }: { product: number; level: number | null; qty: number | null }) {
  const [s, action, pending] = useActionState(setReorder, null);
  return (
    <form action={action} className="flex items-center justify-end gap-1">
      <input type="hidden" name="product" value={product} />
      <input name="level" defaultValue={level ?? ''} inputMode="numeric" className="input w-16 px-1 py-0.5 text-right text-sm" placeholder="level" aria-label="Reorder level" title="Reorder level (units)" />
      <input name="qty" defaultValue={qty ?? ''} inputMode="numeric" className="input w-16 px-1 py-0.5 text-right text-sm" placeholder="qty" aria-label="Reorder quantity" title="Reorder quantity" />
      <button className="btn-ghost px-2 py-0.5 text-xs" disabled={pending}>{pending ? '…' : 'Save'}</button>
      {s?.error ? <span className="text-xs text-red-600" title={s.error}>!</span> : s?.ok ? <span className="text-xs text-emerald-600">✓</span> : null}
    </form>
  );
}

export function OrderedForm({ product, today }: { product: number; today: string }) {
  const [s, action, pending] = useActionState(markOrdered, null);
  if (s?.ok) return <Msg s={s} />;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="product" value={product} />
      <label><span className="label text-xs">Supplier reference</span><input name="ref" className="input w-40" required /></label>
      <label><span className="label text-xs">Ordered on</span><input type="date" name="date" defaultValue={today} className="input w-40" /></label>
      <button className="btn" disabled={pending}>Mark ordered</button><Msg s={s} />
    </form>
  );
}

export function CorrectCountForm({ event, qty }: { event: number; qty: number }) {
  const [s, action, pending] = useActionState(correctCount, null);
  return (
    <form action={action} className="inline-flex items-center gap-1">
      <input type="hidden" name="event" value={event} />
      <input name="qty" defaultValue={qty} inputMode="numeric" className="input w-20 py-1 text-right text-sm" aria-label="Corrected count" />
      <button className="text-xs underline" disabled={pending}>Correct</button><Msg s={s} />
    </form>
  );
}

export function CountDayForm({ day }: { day: number }) {
  const [s, action, pending] = useActionState(saveCountDay, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label><span className="label">Weekly stock count day</span>
        <select name="day" defaultValue={day} className="input w-44">{COUNT_DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
      </label>
      <button className="btn" disabled={pending}>Save</button><Msg s={s} />
    </form>
  );
}

/** INV-08 AC1: the product owner: the person to contact to reorder it (from the colleagues list on Operating costs). */
export function OwnerForm({ product, current, people }: { product: number; current: number | null; people: { id: number; name: string }[] }) {
  const [s, action, pending] = useActionState(setOwner, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="product" value={product} />
      <label><span className="label">Product owner (contact for reorder)</span>
        <select name="owner" defaultValue={current ?? ''} className="input" style={{ width: '16rem' }}>
          <option value="">Not set</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <button className={ghost} disabled={pending}>Save</button><Msg s={s} />
      {!people.length && <span className="text-xs text-slate-500">Add people on Operating costs → Colleagues first.</span>}
    </form>
  );
}
