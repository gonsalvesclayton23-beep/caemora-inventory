'use client';
import { useActionState } from 'react';
import type { Result } from '@/lib/data';
import { QUARTER_SETS } from '@/lib/vat';
import { recordVatPaid, setVatQuarters, undoVatPaid } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;

/** SAL-05 AC2: record a quarter's VAT as paid: date, amount (the VAT due to start with) and an optional reference. */
export function VatPaidForm({ company, quarterEnd, vat, today }: { company: string; quarterEnd: string; vat: number; today: string }) {
  const [s, action, pending] = useActionState(recordVatPaid, null);
  return (
    <details className="text-left">
      <summary className="cursor-pointer text-xs text-indigo-600 hover:underline dark:text-indigo-400">Mark as paid</summary>
      <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
        <input name="company" type="hidden" value={company} />
        <input type="hidden" name="quarter_end" value={quarterEnd} />
        <label><span className="label">Date paid</span><input type="date" name="paid_on" defaultValue={today} max={today} className="input w-36" required /></label>
        <label><span className="label">Amount £</span><input type="number" name="amount" step="0.01" min="0.01" defaultValue={vat > 0 ? vat.toFixed(2) : ''} className="input w-28" required /></label>
        <label><span className="label">Reference (optional)</span><input name="reference" className="input w-36" placeholder="e.g. HMRC ref" /></label>
        <button className="btn-success" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        <Msg s={s} />
      </form>
    </details>
  );
}

/** SAL-05 AC2: undo a payment recorded by mistake. */
export function UndoVatPaid({ id }: { id: number }) {
  const [s, action, pending] = useActionState(undoVatPaid, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-slate-500 hover:underline" disabled={pending}>{pending ? '…' : 'Undo'}</button>
      <Msg s={s?.error ? s : null} />
    </form>
  );
}

/** SAL-06 AC1: which months the company's VAT quarters end in. */
export function QuartersForm({ company, current }: { company: string; current: 1 | 2 | 3 }) {
  const [s, action, pending] = useActionState(setVatQuarters, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input name="company" type="hidden" value={company} />
      <label><span className="label">Quarters end in</span>
        <select name="end" defaultValue={current} className="input">
          {([3, 1, 2] as const).map((k) => <option key={k} value={k}>{QUARTER_SETS[k]}</option>)}
        </select>
      </label>
      <button className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      <Msg s={s} />
    </form>
  );
}
