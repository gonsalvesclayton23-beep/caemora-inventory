'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { dateLabel, parseAmount } from '@/lib/format';
import { cur } from '@/lib/payments';
import { matchPreview, type ChoiceBox } from '@/lib/paymentChange';
import type { Result } from '@/lib/data';
import { updatePayment } from '../../actions';

/** PAY-10: the payment's details and every box it could pay; the ticked ones are what it pays. */
export function ChangePaymentForm({ id, currency, boxes, methods, settled, back, initial, initialTicked }: {
  id: number; currency: string; boxes: ChoiceBox[]; methods: string[]; settled: boolean; back: string;
  initial: { amount: string; amountGbp: string; paidOn: string; method: string; reference: string; notes: string }; initialTicked: string[];
}) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, reason: '' });
  const [ticked, setTicked] = useState<string[]>(initialTicked);
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const chosen = boxes.filter((b) => ticked.includes(b.key));
  const amount = parseAmount(v.amount) ?? 0;
  const preview = useMemo(() => matchPreview(amount, chosen), [amount, chosen]);
  const tickedTotal = Math.round(chosen.reduce((n, b) => n + b.available, 0) * 100) / 100;
  const f = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const save = () => start(async () => {
    const r = await updatePayment(id, { ...v, items: chosen.map((b) => b.item) }, settled);
    setS(r);
    if (r.ok) { router.push(back); router.refresh(); }
  });

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <h2 className="font-medium">Payment</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <label><span className="label text-xs">Amount paid ({currency === 'GBP' ? '£' : '₹'}) *</span>
            <input className="input text-right" inputMode="decimal" value={v.amount} onChange={f('amount')} aria-label="Amount paid" /></label>
          {currency !== 'GBP' && <label><span className="label text-xs">£ that left the account</span>
            <input className="input text-right" inputMode="decimal" value={v.amountGbp} onChange={f('amountGbp')} aria-label="£ that left the account" /></label>}
          <label><span className="label text-xs">Date paid *</span><input type="date" className="input" value={v.paidOn} onChange={f('paidOn')} /></label>
          <label><span className="label text-xs">Paid with *</span>
            <select className="input" value={v.method} onChange={f('method')}>
              <option value="">Choose…</option>
              {methods.map((m) => <option key={m}>{m}</option>)}
            </select></label>
          <label><span className="label text-xs">Reference (e.g. Wise transfer no.)</span><input className="input" value={v.reference} onChange={f('reference')} /></label>
          <label><span className="label text-xs">Notes</span><input className="input" value={v.notes} onChange={f('notes')} /></label>
          {settled && <label className="sm:col-span-2 lg:col-span-3"><span className="label text-xs">Reason for changing a settled month *</span>
            <input className="input" value={v.reason} onChange={f('reason')} /></label>}
        </div>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-2 font-medium">Boxes this payment paid</h2>
        <table className="table">
          <thead><tr><th /><th>Box</th><th>Sent</th><th className="num">Total</th><th className="num">Paid by other payments</th><th className="num">This payment pays</th></tr></thead>
          <tbody>{boxes.map((b) => {
            const on = ticked.includes(b.key);
            return (
              <tr key={b.key} className={on ? 'bg-emerald-50 dark:bg-emerald-950/30' : ''}>
                <td><input type="checkbox" checked={on} aria-label={`Paid ${b.label}`}
                  onChange={() => setTicked((t) => (t.includes(b.key) ? t.filter((x) => x !== b.key) : [...t, b.key]))} /></td>
                <td className="font-medium">{b.label}</td>
                <td className="whitespace-nowrap">{dateLabel(b.date)}</td>
                <td className="num">{cur(b.total, currency)}</td>
                <td className="num text-slate-500">{b.byOthers > 0.005 ? cur(b.byOthers, currency) : '—'}</td>
                <td className="num font-medium">{on ? cur(preview.per.get(b.key) ?? 0, currency) : '—'}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!boxes.length && <p className="text-sm text-slate-500">No boxes for this supplier and company with anything left to pay.</p>}
        <div className="mt-3 space-y-1 text-sm tabular-nums">
          <div>Ticked boxes come to <b>{cur(tickedTotal, currency)}</b> · payment <b>{cur(amount, currency)}</b></div>
          {preview.notMatched > 0.005 && <div className="text-amber-700 dark:text-amber-400">{cur(preview.notMatched, currency)} of the payment will not be matched to a box.</div>}
          {preview.short > 0.005 && <div className="text-red-600">{cur(preview.short, currency)} of the ticked boxes will still be left to pay (the newest box is paid last).</div>}
          {preview.notMatched <= 0.005 && preview.short <= 0.005 && chosen.length > 0 && <div className="text-emerald-700 dark:text-emerald-400">✓ The payment exactly pays the {chosen.length} ticked box{chosen.length === 1 ? '' : 'es'}.</div>}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Save payment'}</button>
        <a href={back} className="btn-ghost">Cancel</a>
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}
      </div>
    </div>
  );
}
