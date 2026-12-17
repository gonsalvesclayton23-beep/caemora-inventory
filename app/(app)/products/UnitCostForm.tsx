'use client';
import { useActionState, useState } from 'react';
import { COST_CURRENCIES, CURRENCY_LABEL } from '@/lib/productCost';
import { money } from '@/lib/format';
import { changeUnitCosts } from './actions';

type P = { id: number; agreed_unit_price: number | null; agreed_price_currency: string; agreed_courier_per_unit: number | null; agreed_courier_currency: string };

/** PRD-16 AC3: the form for a product's cost and courier per unit. PRD-29: asking for a change needs a reason. */
export function UnitCostForm({ p, needReason = false, onDone }: { p: P; needReason?: boolean; onDone?: () => void }) {
  const [s, action, pending] = useActionState(async (prev: unknown, f: FormData) => {
    const r = await changeUnitCosts(prev, f);
    if (r?.ok && onDone) setTimeout(onDone, 1500);
    return r;
  }, null);
  const sel = (name: string, v: string, label: string) => (
    <select name={name} defaultValue={v} className="input w-24 py-1" aria-label={label}>{COST_CURRENCIES.map((x) => <option key={x} value={x}>{CURRENCY_LABEL[x]}</option>)}</select>
  );
  return (
    <form action={action} className="grid grid-cols-[auto_5rem_6rem] items-center justify-end gap-1 text-xs">
      <input type="hidden" name="id" value={p.id} />
      <span className="text-slate-500">Product</span>
      <input name="price" defaultValue={p.agreed_unit_price ?? ''} inputMode="decimal" required className="input py-1 text-right" aria-label="Product cost per unit" />
      {sel('price_currency', p.agreed_price_currency, 'Product cost currency')}
      <span className="text-slate-500">Courier</span>
      <input name="courier" defaultValue={p.agreed_courier_per_unit ?? ''} inputMode="decimal" required className="input py-1 text-right" aria-label="Courier per unit" />
      {sel('courier_currency', p.agreed_courier_currency, 'Courier currency')}
      {needReason && <>
        <span className="text-slate-500">Reason</span>
        <input name="reason" required maxLength={300} placeholder="Why it changes" className="input col-span-2 py-1" aria-label="Reason for the change" />
      </>}
      <span />
      <button className="btn-ghost col-span-2 border border-slate-300 py-1 dark:border-slate-700" disabled={pending}>
        {pending ? 'Sending…' : needReason ? 'Send for approval' : 'Save'}</button>
      {s?.error && <span className="col-span-3 text-right text-red-600">{s.error}</span>}
      {s?.ok && <span className="col-span-3 text-right text-emerald-600">{s.status ?? 'Saved'}</span>}
    </form>
  );
}

/**
 * PRD-29: once entered, a product's cost and courier per unit are locked (🔒). The super admin changes them straight away;
 * anyone else on the team asks for a change with a reason, which waits for the super admin (PRD-12). A product with no
 * figures yet has them set by an admin. Viewers only see them.
 */
export function LockedCost({ p, superAdmin, admin, staff, waiting }: { p: P; superAdmin: boolean; admin: boolean; staff: boolean; waiting?: boolean }) {
  const [open, setOpen] = useState(false);
  const locked = p.agreed_unit_price != null || p.agreed_courier_per_unit != null;
  if (!locked && admin) return <UnitCostForm p={p} />;
  const fig = (v: number | null, c: string) => (v != null ? money(v, c as 'INR') : '—');
  return (
    <div className="space-y-1 text-xs">
      <div className="inline-grid grid-cols-[auto_auto] gap-x-2 text-right tabular-nums">
        <span className="text-slate-500">Product</span><span className="font-medium">{fig(p.agreed_unit_price, p.agreed_price_currency)}</span>
        <span className="text-slate-500">Courier</span><span className="font-medium">{fig(p.agreed_courier_per_unit, p.agreed_courier_currency)}</span>
      </div>
      {locked && <div className="text-slate-500" title="Locked: only the super admin changes it; anyone else asks, and it waits for approval">🔒 Locked: only the super admin changes it</div>}
      {waiting && <div className="text-amber-700 dark:text-amber-400">A change is waiting for approval</div>}
      {locked && staff && (open
        ? <div className="space-y-1"><UnitCostForm p={p} needReason={!superAdmin} onDone={() => setOpen(false)} />
            <button type="button" className="text-slate-500 hover:underline" onClick={() => setOpen(false)}>Cancel</button></div>
        : <button type="button" className="text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setOpen(true)}>{superAdmin ? 'Change' : 'Request a change'}</button>)}
    </div>
  );
}
