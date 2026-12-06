'use client';
import { useActionState } from 'react';
import { COST_CURRENCIES, CURRENCY_LABEL } from '@/lib/productCost';
import { updateUnitCosts } from './actions';

/** PRD-16 AC3: the product's agreed cost and courier per unit (admins). A change to an existing figure waits for the super admin. */
export function UnitCostForm({ p }: { p: { id: number; agreed_unit_price: number | null; agreed_price_currency: string; agreed_courier_per_unit: number | null; agreed_courier_currency: string } }) {
  const [s, action, pending] = useActionState(updateUnitCosts, null);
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
      <span />
      <button className="btn-ghost col-span-2 py-1" disabled={pending}>Save</button>
      {s?.error && <span className="col-span-3 text-right text-red-600">{s.error}</span>}
      {s?.ok && <span className="col-span-3 text-right text-emerald-600">{s.status ?? 'Saved'}</span>}
    </form>
  );
}
