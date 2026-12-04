'use client';
import { useActionState, useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { ProductPicker, type PickedProduct } from '@/components/ProductPicker';
import { REMOVAL_TYPES, validateRemovalLine } from '@/lib/returns';
import { addShipment, saveRemovalOrder, type RemovalLineInput, type RemovalOrderInput } from './actions';

type Opt = { value: string; label: string };
type Line = RemovalLineInput & { product: PickedProduct | null };
const blank = (): Line => ({ product_id: null, product: null, fnsku: '', asin: '', requested: '', cancelled: '', disposed: '', disposition: '', loss_reason: '', liquidation_gbp: '' });

/** RET-06: a removal order: the order (ID, company, type, request date) and its products (from the catalogue), with
 *  Amazon's requested, cancelled and disposed quantities and its sellable/unsellable marking. */
export function RemovalOrderForm({ initial, companies, lossReasons, canEdit }: {
  initial: Omit<RemovalOrderInput, 'lines'> & { lines: Line[] }; companies: Opt[]; lossReasons: Opt[]; canEdit: boolean;
}) {
  const [v, setV] = useState(initial.lines.length ? initial : { ...initial, lines: [blank()] });
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const setLine = (i: number, patch: Partial<Line>) => setV((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const returnType = v.order_type === 'return';
  const save = () => start(async () => {
    const r = await saveRemovalOrder({ ...v, lines: v.lines.map(({ product, ...l }) => ({ ...l, product_id: product?.id ?? null })) });
    setS(r);
  });
  return (
    <div className="space-y-3">
      <fieldset disabled={!canEdit} className="card grid gap-3 sm:grid-cols-4">
        <label><span className="label">Company</span>
          <select value={v.company} onChange={(e) => setV({ ...v, company: e.target.value })} className="input"><option value="">Choose…</option>{companies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
        <label><span className="label">Removal order ID</span><input value={v.removal_order_id} onChange={(e) => setV({ ...v, removal_order_id: e.target.value })} className="input" /></label>
        <label><span className="label">Order type</span>
          <select value={v.order_type} onChange={(e) => setV({ ...v, order_type: e.target.value })} className="input">{REMOVAL_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          <span className="text-xs text-slate-500">{REMOVAL_TYPES.find((t) => t.key === v.order_type)?.note}</span>
        </label>
        <label><span className="label">Request date</span><input type="date" value={v.requested_on} onChange={(e) => setV({ ...v, requested_on: e.target.value })} className="input" /></label>
        <label className="sm:col-span-4"><span className="label">Notes</span><input value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className="input" /></label>
      </fieldset>
      <fieldset disabled={!canEdit} className="card space-y-3">
        <h2 className="font-medium">Products</h2>
        {v.lines.map((l, i) => {
          const err = l.requested ? validateRemovalLine(l) : null;
          return (
            <div key={l.id ?? `n${i}`} className="grid gap-2 border-b border-slate-100 pb-3 last:border-0 sm:grid-cols-6 dark:border-slate-800">
              <div className="sm:col-span-3"><span className="label text-xs">Product (from the catalogue)</span>
                <ProductPicker value={l.product} onChange={(p) => setLine(i, { product: p })} find={l.fnsku || l.asin} disabled={!canEdit} /></div>
              <label><span className="label text-xs">FNSKU</span><input value={l.fnsku} onChange={(e) => setLine(i, { fnsku: e.target.value })} className="input" /></label>
              <label><span className="label text-xs">ASIN</span><input value={l.asin} onChange={(e) => setLine(i, { asin: e.target.value })} className="input" /></label>
              <label><span className="label text-xs">Amazon&apos;s marking</span>
                <select value={l.disposition} onChange={(e) => setLine(i, { disposition: e.target.value })} className="input"><option value="">—</option><option value="sellable">Sellable</option><option value="unsellable">Unsellable</option></select>
              </label>
              <label><span className="label text-xs">Requested</span><input value={l.requested} onChange={(e) => setLine(i, { requested: e.target.value })} inputMode="numeric" className="input text-right" /></label>
              <label><span className="label text-xs">Cancelled</span><input value={l.cancelled} onChange={(e) => setLine(i, { cancelled: e.target.value })} inputMode="numeric" className="input text-right" placeholder="0" /></label>
              {returnType ? (
                <label><span className="label text-xs">Disposed by Amazon</span><input value={l.disposed} onChange={(e) => setLine(i, { disposed: e.target.value })} inputMode="numeric" className="input text-right" placeholder="0" /></label>
              ) : <div className="self-end pb-2 text-xs text-slate-500">All not cancelled are {v.order_type === 'liquidation' ? 'liquidated' : 'disposed'}</div>}
              {(!returnType || Number(l.disposed) > 0) && (
                <label><span className="label text-xs">Loss reason</span>
                  <select value={l.loss_reason} onChange={(e) => setLine(i, { loss_reason: e.target.value })} className="input"><option value="">Automatic</option>{lossReasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
                </label>
              )}
              {v.order_type === 'liquidation' && <label><span className="label text-xs">Liquidation £ paid</span><input value={l.liquidation_gbp} onChange={(e) => setLine(i, { liquidation_gbp: e.target.value })} inputMode="decimal" className="input text-right" /></label>}
              <div className="flex items-end gap-2 sm:col-span-6">
                {err && <span className="text-xs text-red-600">{err}</span>}
                {!l.id && v.lines.length > 1 && <button type="button" onClick={() => setV((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))} className="text-xs text-slate-500 hover:underline">Remove</button>}
              </div>
            </div>
          );
        })}
        {canEdit && <button type="button" onClick={() => setV((x) => ({ ...x, lines: [...x.lines, blank()] }))} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">+ Add another product</button>}
      </fieldset>
      {canEdit && (
        <div className="flex items-center gap-3">
          <button type="button" onClick={save} className="btn" disabled={pending}>{pending ? 'Saving…' : v.id ? 'Save changes' : 'Add removal order'}</button>
          {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
          {!returnType && <span className="text-xs text-slate-500">Nothing is shipped back: the disposed units are recorded as losses{v.order_type === 'liquidation' ? ', and the £ paid as a reimbursement' : ''}.</span>}
        </div>
      )}
    </div>
  );
}

/** RET-06 AC1: a parcel: tracking, carrier, ship date, and how many of each product are in it (up to what is left to ship). */
export function ShipmentForm({ order, today, carriers, lines }: { order: number; today: string; carriers: Opt[]; lines: { id: number; name: string; left: number }[] }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(addShipment, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="order" value={order} />
      <div className="grid gap-2 sm:grid-cols-4">
        <label><span className="label text-xs">Tracking number</span><input name="tracking_no" className="input" required /></label>
        <label><span className="label text-xs">Carrier</span><select name="carrier" className="input"><option value="">From the number</option>{carriers.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
        <label><span className="label text-xs">Ship date</span><input type="date" name="ship_date" defaultValue={today} max={today} className="input" /></label>
      </div>
      <table className="table">
        <thead><tr><th>Product</th><th className="num">Left to ship</th><th className="num">In this parcel</th></tr></thead>
        <tbody>{lines.map((l) => (
          <tr key={l.id}><td>{l.name}</td><td className="num">{l.left}</td>
            <td className="num"><input name={`qty_${l.id}`} inputMode="numeric" className="input text-right" style={{ width: '6rem' }} disabled={l.left === 0} aria-label={`${l.name}: units in this parcel`} /></td></tr>
        ))}</tbody>
      </table>
      <div className="flex items-center gap-3"><button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Add parcel'}</button>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}</div>
    </form>
  );
}
