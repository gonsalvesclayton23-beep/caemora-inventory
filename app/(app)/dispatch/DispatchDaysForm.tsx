'use client';
import { useActionState } from 'react';
import type { Result } from '@/lib/data';
import { COUNT_DAYS } from '@/lib/inventory';
import { saveDispatchDays } from './actions';

/** DSP-03: tick the days the dispatch team works. */
export function DispatchDaysForm({ days }: { days: number[] }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(saveDispatchDays, null);
  // Monday first, as people read a week
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      {order.map((i) => (
        <label key={i} className="flex items-center gap-1 text-sm"><input type="checkbox" name="days" value={i} defaultChecked={days.includes(i)} />{COUNT_DAYS[i].slice(0, 3)}</label>
      ))}
      <button className="btn" disabled={pending}>Save</button>
      {s?.error && <span className="text-sm text-red-600">{s.error}</span>}
      {s?.ok && <span className="text-sm text-emerald-600">{s.status}</span>}
    </form>
  );
}
