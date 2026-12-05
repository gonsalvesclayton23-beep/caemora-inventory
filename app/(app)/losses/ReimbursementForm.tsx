'use client';
import { useActionState } from 'react';
import type { Result } from '@/lib/data';
import { addReimbursement } from './actions';

/** LOS-06: record money paid back against this loss (who recorded it is kept). */
export function ReimbursementForm({ loss, today, openUnits }: { loss: number; today: string; openUnits: number }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(addReimbursement, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="loss" value={loss} />
      <label><span className="label text-xs">Date paid</span><input type="date" name="paid_on" defaultValue={today} max={today} className="input" style={{ width: '10rem' }} /></label>
      <label><span className="label text-xs">Amount</span><input name="amount" inputMode="decimal" className="input text-right" style={{ width: '7rem' }} required /></label>
      <label><span className="label text-xs">Currency</span><select name="currency" className="input" style={{ width: '5rem' }}><option value="GBP">£</option><option value="INR">₹</option></select></label>
      <label><span className="label text-xs">Units it covers</span><input name="units" inputMode="numeric" placeholder={String(openUnits)} className="input text-right" style={{ width: '6rem' }} /></label>
      <label><span className="label text-xs">Reference</span><input name="reference" placeholder="e.g. Amazon reimbursement ID" className="input" style={{ width: '14rem' }} /></label>
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Record'}</button>
      {s?.error && <span className="text-sm text-red-600">{s.error}</span>}{s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
    </form>
  );
}
