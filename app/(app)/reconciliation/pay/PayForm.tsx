'use client';
import { payTone } from '@/lib/payTone';
import { useMemo, useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { cur, payAmount, type Warning } from '@/lib/payments';
import { addPaymentMethod, recordPayment, type PayInput } from './actions';

/** PAY-05: a box (or a product not boxed yet) to pay for, with each product's goods, courier and total. */
export interface PayBox {
  key: string; item: { shipment_id: number } | { line_id: number }; label: string; date: string | null; invoices: string | null;
  products: { line_id: number; name: string; units: number; goods: number; courier: number; value: number }[];
  units: number; goods: number; courier: number; total: number; paid: number; left: number; status: string; warnings: Warning[]; fx: Warning | null;
}

const TONE: Record<string, string> = {
  red: 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200',
  green: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  amber: 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
};
export const Chip = ({ w }: { w: Warning }) => <li className={`rounded px-2 py-0.5 text-xs ${TONE[w.tone]}`}>{w.tone === 'red' ? '▲ ' : w.tone === 'green' ? '▼ ' : ''}{w.text}</li>;

/** PAY-05: tick one box or several, check what changed, then record what left the UK. It only informs: nothing stops the payment. */
/** PAY-13: ₹ per £1 from the two figures typed, or null until both are numbers. */
const perPound = (inr: string, gbp: string) => {
  const a = Number(inr.replace(/,/g, '')), b = Number(gbp.replace(/,/g, ''));
  return a > 0 && b > 0 ? (a / b).toFixed(2) : null;
};

export function PayForm({ boxes: invoices, methods: initialMethods, canAddMethod, initialTicked, vendorId, company, currency, today, companies }: {
  boxes: PayBox[]; methods: string[]; canAddMethod: boolean; initialTicked: string[]; vendorId: number; company: string;
  currency: 'INR' | 'GBP'; today: string; companies: { code: string; name: string }[];
}) {
  const [methods, setMethods] = useState(initialMethods);
  const [newMethod, setNewMethod] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>(initialTicked);   // PAY-07 AC1: "Pay this box" arrives with it ticked
  const suggested = useMemo(() => payAmount('other', invoices.map((i) => ({ invoice_key: i.key, left_to_pay: i.left })), ticked, null), [invoices, ticked]);
  const [typed, setTyped] = useState<string | null>(null);
  const [v, setV] = useState({ amountGbp: '', paidOn: today, method: initialMethods.includes('Wise') ? 'Wise' : initialMethods[0] ?? '', reference: '', paidFromCompany: company, notes: '' });
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const amount = typed ?? (suggested ? String(suggested) : '');
  const reds = invoices.filter((i) => ticked.includes(i.key)).reduce((n, i) => n + i.warnings.filter((w) => w.tone === 'red').length + (i.fx?.tone === 'red' ? 1 : 0), 0);
  const toggle = (k: string) => { setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k])); setTyped(null); };

  const save = () => start(async () => {
    const chosen = invoices.filter((i) => ticked.includes(i.key));
    const input: PayInput = { vendorId, company, currency, amount, ...v, items: chosen.map((i) => i.item),
      warnings: chosen.map((i) => ({ invoice: i.label, items: [...i.warnings, ...(i.fx ? [i.fx] : [])] })) };
    const r = await recordPayment(input);
    setS(r);
    if (r.ok) { setTicked([]); setTyped(null); setV({ ...v, amountGbp: '', reference: '', notes: '' }); }
  });

  // PAY-06 AC2: an admin adds a method without leaving the page
  const addMethod = () => start(async () => {
    const name = (newMethod ?? '').trim();
    const r = await addPaymentMethod(name);
    setS(r);
    if (r.ok) { setMethods((m) => (m.includes(name) ? m : [...m, name])); setV((x) => ({ ...x, method: name })); setNewMethod(null); }
  });

  return (
    <div className="space-y-4">
      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th /><th>Box</th><th>Product</th><th className="num">Units</th><th className="num">Goods</th><th className="num">Courier</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Left to pay</th><th>Check before paying</th></tr></thead>
          {invoices.map((i) => (
            <tbody key={i.key} className="border-t-2 border-slate-200 dark:border-slate-700">
              {i.products.map((p, n) => (
                <tr key={p.line_id} className="align-top">
                  {n === 0 && <>
                    <td rowSpan={i.products.length + (i.products.length > 1 ? 1 : 0)}><input type="checkbox" aria-label={`Pay ${i.label}`} checked={ticked.includes(i.key)} disabled={i.left <= 0} onChange={() => toggle(i.key)} /></td>
                    <td rowSpan={i.products.length + (i.products.length > 1 ? 1 : 0)} className="whitespace-nowrap"><div className="font-medium">{i.label}</div>
                      <div className="text-xs text-slate-500">{i.date ?? ''}{i.invoices && ` · inv. ${i.invoices}`}</div>
                      <div className={`text-xs ${i.status === 'paid' ? 'text-emerald-600' : i.status === 'part' ? 'text-amber-600' : 'text-slate-500'}`}>{i.status === 'paid' ? 'Paid' : i.status === 'part' ? 'Part paid' : 'Unpaid'}</div></td>
                  </>}
                  <td>{p.name}</td>
                  <td className="num">{p.units}</td>
                  <td className="num">{cur(p.goods, currency, 2)}</td>
                  <td className="num">{cur(p.courier, currency, 2)}</td>
                  <td className="num">{cur(p.value, currency, 2)}</td>
                  {n === 0 && <>
                    <td rowSpan={i.products.length + (i.products.length > 1 ? 1 : 0)} className={`num ${payTone('paid', i.paid)}`}>{i.paid ? cur(i.paid, currency, 2) : '—'}</td>
                    <td rowSpan={i.products.length + (i.products.length > 1 ? 1 : 0)} className={`num font-medium ${payTone('left', i.left)}`}>{cur(i.left, currency, 2)}</td>
                    <td rowSpan={i.products.length + (i.products.length > 1 ? 1 : 0)} className="min-w-80">
                      {i.warnings.length || i.fx ? <ul className="space-y-1">{i.warnings.map((w, k) => <Chip key={k} w={w} />)}{i.fx && <Chip w={i.fx} />}</ul>
                        : <span className="text-xs text-slate-500">Nothing changed since the last purchase.</span>}
                    </td>
                  </>}
                </tr>
              ))}
              {i.products.length > 1 && (
                <tr className="font-medium"><td>Box total</td><td className="num">{i.units}</td><td className="num">{cur(i.goods, currency, 2)}</td>
                  <td className="num">{cur(i.courier, currency, 2)}</td><td className="num">{cur(i.total, currency, 2)}</td></tr>
              )}
            </tbody>
          ))}
        </table>
        {!invoices.length && <p className="p-2 text-sm text-slate-500">Nothing to pay here.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-medium">Payment{ticked.length ? ` for ${ticked.length} box${ticked.length === 1 ? '' : 'es'}` : ''}</h2>
        {reds > 0 && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">{reds} thing{reds === 1 ? '' : 's'} went up on the ticked boxes (in red above). You can still pay; they are kept with the payment so you can raise them with the supplier.</p>}
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <label><span className="label text-xs">Amount ({currency === 'INR' ? '₹' : '£'}) *</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setTyped(e.target.value)} /></label>
          {currency === 'INR' && <label><span className="label text-xs">£ that left the account</span><input className="input" inputMode="decimal" value={v.amountGbp} onChange={(e) => setV({ ...v, amountGbp: e.target.value })} />
            {/* PAY-13: the rate this works out at, as it is typed (more than 10% from the ECB rate is refused) */}
            {perPound(amount, v.amountGbp) && <span className="mt-0.5 block text-xs text-slate-500">= ₹{perPound(amount, v.amountGbp)} per £1</span>}</label>}
          <label><span className="label text-xs">Paid on *</span><input className="input" type="date" value={v.paidOn} onChange={(e) => setV({ ...v, paidOn: e.target.value })} /></label>
          <label><span className="label text-xs">Paid with</span>
            {newMethod == null ? (
              <select className="input" value={v.method} onChange={(e) => (e.target.value === '__new' ? setNewMethod('') : setV({ ...v, method: e.target.value }))}>
                {methods.map((m) => <option key={m} value={m}>{m}</option>)}
                {canAddMethod && <option value="__new">+ New method…</option>}
              </select>
            ) : (
              <span className="flex gap-1">
                <input className="input" autoFocus value={newMethod} onChange={(e) => setNewMethod(e.target.value)} placeholder="e.g. Amex card" />
                <button type="button" className="btn-ghost text-xs" disabled={pending || !newMethod.trim()} onClick={addMethod}>Add</button>
                <button type="button" className="btn-ghost text-xs" onClick={() => setNewMethod(null)}>✕</button>
              </span>
            )}</label>
          <label><span className="label text-xs">Reference</span><input className="input" value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} placeholder="Wise transfer no." /></label>
          <label><span className="label text-xs">Paid from</span>
            <select className="input" value={v.paidFromCompany} onChange={(e) => setV({ ...v, paidFromCompany: e.target.value })}>
              {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}<option value="__other">Personal / other</option>
            </select></label>
          <label className="sm:col-span-3 lg:col-span-6"><span className="label text-xs">Notes</span><input className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Record payment'}</button>
          {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
        </div>
      </section>
    </div>
  );
}
