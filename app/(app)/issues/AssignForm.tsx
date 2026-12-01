'use client';
import { useActionState, useState } from 'react';
import type { Result } from '@/lib/data';
import { assignWarning } from './actions';

/** FLG-05 AC4: "Assign to…": make this warning a to-do for someone, with an optional note. */
export function AssignForm({ flag, people, moneyOnly }: { flag: number; people: { id: string; name: string; role: string }[]; moneyOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState<Result | null, FormData>(assignWarning, null);
  const choices = people.filter((p) => !moneyOnly || p.role === 'admin' || p.role === 'super_admin');
  if (s?.ok) return <span className="text-sm text-emerald-600">{s.status}</span>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="btn-ghost border border-slate-300 dark:border-slate-700">Assign to…</button>;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="flag" value={flag} />
      <select name="to" className="input" style={{ width: '12rem' }} required defaultValue="">
        <option value="" disabled>Who?</option>{choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <input name="note" placeholder="Note (optional)" className="input" style={{ width: '14rem' }} />
      <button className="btn" disabled={pending}>{pending ? 'Assigning…' : 'Assign'}</button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500 hover:underline">Cancel</button>
      {s?.error && <span className="text-sm text-red-600">{s.error}</span>}
    </form>
  );
}
