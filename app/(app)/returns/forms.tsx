'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { REFUND_TYPES, validateParts } from '@/lib/returns';
import { ProductPicker, type PickedProduct } from '@/components/ProductPicker';
import { actionPart, markRefurbished, markSentFba, receiveReturn, saveListItem, saveReturn, saveReturnDays } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;
const ghost = 'btn-ghost border border-slate-300 dark:border-slate-700';
type Opt = { value: string; label: string };
export type ReturnDraft = Record<string, any> & { id?: number; kind: 'customer' | 'removal' };

/** RET-01: a customer return or an Amazon removal order. The product is matched to the catalogue (FNSKU, then ASIN, then name). */
export function ReturnForm({ draft, companies, platforms, carriers, reasons }: { draft: ReturnDraft; companies: Opt[]; platforms: Opt[]; carriers: Opt[]; reasons: string[] }) {
  const [s, action, pending] = useActionState(saveReturn, null);
  const removal = draft.kind === 'removal';
  const v = (k: string) => (draft[k] == null ? '' : String(draft[k]));
  // PRD-10: the product is chosen from the catalogue; on a removal the FNSKU or ASIN pre-selects it
  const [product, setProduct] = useState<PickedProduct | null>(draft.product_id ? { id: draft.product_id, name: draft.product_name ?? '', cae_code: draft.product_cae ?? null } : null);
  const [fnsku, setFnsku] = useState(v('fnsku'));
  const [asin, setAsin] = useState(v('asin'));
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-4">
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      <input type="hidden" name="kind" value={draft.kind} />
      <label><span className="label">Company</span>
        <select name="company" defaultValue={v('company_code')} className="input" required><option value="">Choose…</option>{companies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
      </label>
      {removal ? (
        <>
          <label><span className="label">Removal order ID</span><input name="removal_order_id" defaultValue={v('removal_order_id')} className="input" required /></label>
          <label><span className="label">Removal date</span><input type="date" name="removal_date" defaultValue={v('removal_date')} className="input" /></label>
          <label><span className="label">Removal quantity</span><input name="qty" defaultValue={v('qty')} inputMode="numeric" className="input text-right" required /></label>
          <label><span className="label">FNSKU</span><input name="fnsku" value={fnsku} onChange={(e) => setFnsku(e.target.value)} className="input" /></label>
          <label><span className="label">ASIN</span><input name="asin" value={asin} onChange={(e) => setAsin(e.target.value)} className="input" /></label>
          <div className="sm:col-span-2"><span className="label">Product (from the catalogue)</span><ProductPicker name="product_id" required value={product} onChange={setProduct} find={fnsku || asin} /></div>
          <label><span className="label">Dispatched quantity</span><input name="dispatched_qty" defaultValue={v('dispatched_qty')} inputMode="numeric" className="input text-right" /></label>
        </>
      ) : (
        <>
          <label><span className="label">Platform</span>
            <select name="platform" defaultValue={v('platform')} className="input" required><option value="">Choose…</option>{platforms.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
          </label>
          <div className="sm:col-span-2"><span className="label">Product (from the catalogue)</span><ProductPicker name="product_id" required value={product} onChange={setProduct} /></div>
          <label><span className="label">Quantity</span><input name="qty" defaultValue={v('qty')} inputMode="numeric" className="input text-right" required /></label>
          <label className="sm:col-span-2"><span className="label">Return reason</span>
            <input name="return_reason" defaultValue={v('return_reason')} list="return-reasons" className="input" placeholder="Choose or type" />
            <datalist id="return-reasons">{reasons.map((r) => <option key={r} value={r} />)}</datalist>
          </label>
          <label><span className="label">Buyer (optional)</span><input name="buyer" defaultValue={v('buyer')} className="input" /></label>
          <label><span className="label">Order / shipment ID</span><input name="order_ref" defaultValue={v('order_ref')} className="input" /></label>
          <label><span className="label">Refunded to buyer £</span><input name="refund_gbp" defaultValue={v('refund_gbp')} inputMode="decimal" className="input text-right" /></label>
          {/* RET-07: how and when the buyer was refunded, and the return postage we paid */}
          <label className="sm:col-span-2"><span className="label">How the buyer was refunded</span>
            <select name="refund_type" defaultValue={v('refund_type')} className="input"><option value="">Not refunded yet</option>{REFUND_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
            <span className="text-xs text-slate-500">A returnless refund means nothing comes back: it is recorded as a loss straight away.</span>
          </label>
          <label><span className="label">Refund date</span><input type="date" name="refund_on" defaultValue={v('refund_on')} className="input" /></label>
          <label><span className="label">Return postage we paid £</span><input name="return_postage_gbp" defaultValue={v('return_postage_gbp')} inputMode="decimal" className="input text-right" /></label>
        </>
      )}
      <label><span className="label">Carrier</span>
        <select name="carrier" defaultValue={v('carrier')} className="input"><option value="">—</option>{carriers.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
      </label>
      <label><span className="label">Tracking number</span><input name="tracking_no" defaultValue={v('tracking_no')} className="input" /></label>
      <label><span className="label">Tracking date</span><input type="date" name="tracking_date" defaultValue={v('tracking_date')} className="input" /></label>
      <label className="sm:col-span-4"><span className="label">Notes</span><input name="notes" defaultValue={v('notes')} className="input" /></label>
      <div className="flex items-center gap-3 sm:col-span-4"><button className="btn" disabled={pending}>{pending ? 'Saving…' : draft.id ? 'Save changes' : removal ? 'Add removal' : 'Add return'}</button><Msg s={s} /></div>
    </form>
  );
}

/** RET-02: received: date, quantity and condition (a parcel can be split across conditions; the parts must add up). */
export function ReceiveForm({ id, today, expected, conditions, current }: {
  id: number; today: string; expected: number; conditions: Opt[]; current: { received_on: string | null; received_qty: number | null; parts: { condition: string; qty: number }[] };
}) {
  const [s, action, pending] = useActionState(receiveReturn, null);
  const [qty, setQty] = useState(current.received_qty == null ? String(expected) : String(current.received_qty));
  const [parts, setParts] = useState<{ condition: string; qty: string }[]>(current.parts.length ? current.parts.map((p) => ({ condition: p.condition, qty: String(p.qty) })) : [{ condition: '', qty: current.received_qty == null ? String(expected) : String(current.received_qty) }]);
  const n = Number(qty);
  const err = qty === '' || !Number.isInteger(n) || n < 0 ? 'Enter the quantity received, 0 or more'
    : n > 0 ? validateParts(n, parts.map((p) => ({ condition: p.condition, qty: Number(p.qty) }))) : null;
  const set = (i: number, k: 'condition' | 'qty', val: string) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: val } : p)));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-4">
        <label><span className="label">Date received</span><input type="date" name="received_on" defaultValue={current.received_on ?? today} max={today} className="input" required /></label>
        <label><span className="label">Quantity received</span>
          <input name="received_qty" value={qty} onChange={(e) => { setQty(e.target.value); if (parts.length === 1) set(0, 'qty', e.target.value); }} inputMode="numeric" className="input text-right" required />
          <span className="text-xs text-slate-500">{expected} expected</span>
        </label>
      </div>
      {n > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium">Condition{parts.length > 1 ? 's' : ''}</div>
          {parts.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select name={`cond_${i}`} value={p.condition} onChange={(e) => set(i, 'condition', e.target.value)} className="input" style={{ width: '14rem' }} required>
                <option value="">Choose…</option>{conditions.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <input name={`qty_${i}`} value={p.qty} onChange={(e) => set(i, 'qty', e.target.value)} inputMode="numeric" className="input text-right" style={{ width: '6rem' }} aria-label="Quantity in this condition" />
              {parts.length > 1 && <button type="button" onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))} className="text-xs text-slate-500 hover:underline">Remove</button>}
            </div>
          ))}
          {parts.length < 10 && <button type="button" onClick={() => setParts((ps) => [...ps, { condition: '', qty: '' }])} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">+ Split into another condition</button>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={pending || !!err}>{pending ? 'Saving…' : current.received_qty == null ? 'Received' : 'Correct the receipt'}</button>
        {err && qty !== '' && <span className="text-sm text-amber-600">{err}</span>}
        <span className="text-xs text-slate-500">Received by is you, the person signed in.</span>
        <Msg s={s} />
      </div>
    </form>
  );
}

/** RET-03: the action for a part; a disposal asks the loss reason. */
export function ActionForm({ part, returnId, today, actions, lossReasons }: { part: number; returnId: number; today: string; actions: (Opt & { effect: string })[]; lossReasons: Opt[] }) {
  const [s, action, pending] = useActionState(actionPart, null);
  const [act, setAct] = useState('');
  const effect = actions.find((a) => a.value === act)?.effect;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="part" value={part} /><input type="hidden" name="return" value={returnId} />
      <label><span className="label text-xs">Action</span>
        <select name="action" value={act} onChange={(e) => setAct(e.target.value)} className="input" style={{ width: '13rem' }} required>
          <option value="">Choose…</option>{actions.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </label>
      {effect === 'loss' && (
        <label><span className="label text-xs">Loss reason</span>
          <select name="loss_reason" defaultValue="disposed_unsellable" className="input" style={{ width: '12rem' }}>{lossReasons.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select>
        </label>
      )}
      <label><span className="label text-xs">Date</span><input type="date" name="action_on" defaultValue={today} max={today} className="input" style={{ width: '10rem' }} /></label>
      <label><span className="label text-xs">Remark</span><input name="remark" className="input" style={{ width: '14rem' }} placeholder={effect === 'loss' ? 'e.g. Expired 06/2026' : 'optional'} /></label>
      <button className="btn" disabled={pending || !act}>{pending ? 'Saving…' : 'Save'}</button><Msg s={s} />
    </form>
  );
}

export function RefurbishedForm({ part, returnId, today }: { part: number; returnId: number; today: string }) {
  const [s, action, pending] = useActionState(markRefurbished, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="part" value={part} /><input type="hidden" name="return" value={returnId} />
      <input type="date" name="on" defaultValue={today} max={today} className="input" style={{ width: '10rem' }} aria-label="Date refurbished" />
      <button className={ghost} disabled={pending}>Refurbished: add to stock</button><Msg s={s} />
    </form>
  );
}

export function SentForm({ part, returnId, today }: { part: number; returnId: number; today: string }) {
  const [s, action, pending] = useActionState(markSentFba, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="part" value={part} /><input type="hidden" name="return" value={returnId} />
      <input name="ref" placeholder="FBA shipment ID" className="input" style={{ width: '11rem' }} required />
      <input type="date" name="on" defaultValue={today} max={today} className="input" style={{ width: '10rem' }} aria-label="Date sent" />
      <button className={ghost} disabled={pending}>Sent</button><Msg s={s} />
    </form>
  );
}

/** Settings: one item of a list (add, rename, switch off); actions say what choosing them does; carriers their tracking page. */
export function ListItemForm({ kind, item }: { kind: string; item?: { code: string; label: string; active: boolean; effect?: string | null; track_url?: string | null } }) {
  const [s, action, pending] = useActionState(saveListItem, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 py-1">
      <input type="hidden" name="kind" value={kind} />{item && <input type="hidden" name="code" value={item.code} />}
      <input name="label" defaultValue={item?.label ?? ''} placeholder={item ? '' : 'Add…'} className="input" style={{ width: '14rem' }} />
      {kind === 'action' && (
        <select name="effect" defaultValue={item?.effect ?? 'none'} className="input" style={{ width: '12rem' }} aria-label="What it does">
          <option value="stock">Back into home stock</option><option value="refurbish">Refurbish, then stock</option>
          <option value="fba">Hold for FBA</option><option value="loss">Record a loss</option><option value="none">Nothing else</option>
        </select>
      )}
      {kind === 'carrier' && <input name="track_url" defaultValue={item?.track_url ?? ''} placeholder="Tracking page, {n} = number" className="input" style={{ width: '20rem' }} />}
      {item && <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={item.active} /> In use</label>}
      <button className={ghost} disabled={pending}>{item ? 'Save' : 'Add'}</button><Msg s={s} />
    </form>
  );
}

export function DaysForm({ values }: { values: Record<string, number> }) {
  const [s, action, pending] = useActionState(saveReturnDays, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label><span className="label text-xs">Days in transit before &quot;Chase return&quot;</span><input name="returns_chase_days" defaultValue={values.returns_chase_days} className="input" style={{ width: '7rem' }} /></label>
      <label><span className="label text-xs">Returns of one product…</span><input name="frequent_returns_count" defaultValue={values.frequent_returns_count} className="input" style={{ width: '7rem' }} /></label>
      <label><span className="label text-xs">…within days (Frequent returns)</span><input name="frequent_returns_days" defaultValue={values.frequent_returns_days} className="input" style={{ width: '7rem' }} /></label>
      <label><span className="label text-xs">Days before &quot;Removal still in process&quot;</span><input name="removal_in_process_days" defaultValue={values.removal_in_process_days} className="input" style={{ width: '7rem' }} /></label>
      <label><span className="label text-xs">Amazon claim window (days)</span><input name="amazon_claim_days" defaultValue={values.amazon_claim_days} className="input" style={{ width: '7rem' }} /></label>
      <button className="btn" disabled={pending}>Save</button><Msg s={s} />
    </form>
  );
}
