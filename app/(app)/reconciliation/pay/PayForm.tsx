'use client';
import { useMemo, useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { cur, payAmount, type Warning } from '@/lib/payments';
import { recordPayment, type PayInput } from './actions';

export interface PayInvoice {
  key: string; label: string; date: string | null; boxes: string | null; units: number; total: number; paid: number; left: number;
  status: string; warnings: Warning[]; fx: Warning | null;
}

const TONE: Record<string, string> = {
  red: 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200',
  green: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  amber: 'bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
};
export const Chip = ({ w }: { w: Warning }) => <li className={`rounded px-2 py-0.5 text-xs ${TONE[w.tone]}`}>{w.tone === 'red' ? '▲ ' : w.tone === 'green' ? '▼ ' : ''}{w.text}</li>;

/** PAY-02: tick the invoices, check what changed, then record what left the UK. It only informs: nothing stops the payment. */
export function PayForm({ invoices, kind, closingBalance, vendorId, company, currency, month, today, companies }: {
  invoices: PayInvoice[]; kind: 'opening' | 'closing' | 'other'; closingBalance: number | null; vendorId: number; company: string;
  currency: 'INR' | 'GBP'; month: string; today: string; companies: { code: string; name: string }[];
}) {
  const unpaid = invoices.filter((i) => i.left > 0);
  const [ticked, setTicked] = useState<string[]>(kind === 'other' ? [] : unpaid.map((i) => i.key));
  const suggested = useMemo(() => payAmount(kind, invoices.map((i) => ({ invoice_key: i.key, left_to_pay: i.left })), ticked, closingBalance), [kind, invoices, ticked, closingBalance]);
  const [typed, setTyped] = useState<string | null>(null);
  const [v, setV] = useState({ amountGbp: '', paidOn: today, method: 'Wise', reference: '', paidFromCompany: company, notes: '' });
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  const amount = typed ?? (suggested ? String(suggested) : '');
  const reds = invoices.filter((i) => ticked.includes(i.key)).reduce((n, i) => n + i.warnings.filter((w) => w.tone === 'red').length + (i.fx?.tone === 'red' ? 1 : 0), 0);
  const toggle = (k: string) => { setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k])); setTyped(null); };

  const save = () => start(async () => {
    const input: PayInput = { vendorId, company, currency, month, kind, amount, ...v, invoices: ticked,
      warnings: invoices.filter((i) => ticked.includes(i.key)).map((i) => ({ invoice: i.label, items: [...i.warnings, ...(i.fx ? [i.fx] : [])] })) };
    const r = await recordPayment(input);
    setS(r);
    if (r.ok) { setTicked([]); setTyped(null); setV({ ...v, amountGbp: '', reference: '', notes: '' }); }
  });

  return (
    <div className="space-y-4">
      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th /><th>Invoice</th><th>Box</th><th className="num">Units</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Left to pay</th><th>Check before paying</th></tr></thead>
          <tbody>{invoices.map((i) => (
            <tr key={i.key} className="align-top">
              <td><input type="checkbox" aria-label={`Pay ${i.label}`} checked={ticked.includes(i.key)} disabled={i.left <= 0} onChange={() => toggle(i.key)} /></td>
              <td className="whitespace-nowrap"><div className="font-medium">{i.label}</div><div className="text-xs text-slate-500">{i.date ?? ''}</div>
                <div className={`text-xs ${i.status === 'paid' ? 'text-emerald-600' : i.status === 'part' ? 'text-amber-600' : 'text-slate-500'}`}>{i.status === 'paid' ? 'Paid' : i.status === 'part' ? 'Part paid' : 'Unpaid'}</div></td>
              <td className="text-xs">{i.boxes ?? '—'}</td>
              <td className="num">{i.units}</td>
              <td className="num">{cur(i.total, currency, 2)}</td>
              <td className="num">{i.paid ? cur(i.paid, currency, 2) : '—'}</td>
              <td className="num font-medium">{cur(i.left, currency, 2)}</td>
              <td className="min-w-80">
                {i.warnings.length || i.fx ? <ul className="space-y-1">{i.warnings.map((w, n) => <Chip key={n} w={w} />)}{i.fx && <Chip w={i.fx} />}</ul>
                  : <span className="text-xs text-slate-500">Nothing changed since the last purchase.</span>}
              </td>
            </tr>
          ))}</tbody>
        </table>
        {!invoices.length && <p className="p-2 text-sm text-slate-500">No invoices to pay here.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-medium">{kind === 'opening' ? 'Opening payment' : kind === 'closing' ? 'Closing payment' : 'Payment'}</h2>
        {reds > 0 && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">{reds} thing{reds === 1 ? '' : 's'} went up on the ticked invoices (in red above). You can still pay; they are kept with the payment so you can raise them with the supplier.</p>}
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <label><span className="label text-xs">Amount ({currency === 'INR' ? '₹' : '£'}) *</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setTyped(e.target.value)} /></label>
          {currency === 'INR' && <label><span className="label text-xs">£ that left the account</span><input className="input" inputMode="decimal" value={v.amountGbp} onChange={(e) => setV({ ...v, amountGbp: e.target.value })} /></label>}
          <label><span className="label text-xs">Paid on *</span><input className="input" type="date" value={v.paidOn} onChange={(e) => setV({ ...v, paidOn: e.target.value })} /></label>
          <label><span className="label text-xs">Method</span><input className="input" value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })} /></label>
          <label><span className="label text-xs">Reference</span><input className="input" value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} placeholder="Wise transfer no." /></label>
          <label><span className="label text-xs">Paid from</span>
            <select className="input" value={v.paidFromCompany} onChange={(e) => setV({ ...v, paidFromCompany: e.target.value })}>
              {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}<option value="__other">Personal / other</option>
            </select></label>
          <label className="sm:col-span-3 lg:col-span-6"><span className="label text-xs">Notes</span><input className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></label>
        </div>
        {kind === 'closing' && <p className="text-xs text-slate-500">Pre-filled with the month&apos;s closing balance; it pays the month&apos;s invoices still open, oldest first.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? 'Saving…' : 'Record payment'}</button>
          {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
        </div>
      </section>
    </div>
  );
}
