'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import type { Result } from '@/lib/data';
import { decidePriceChange, withdrawPriceChange } from './priceChangeActions';

export type PendingChange = { id: number; kind: string; entity_id: number; label: string; summary: string; reason?: string | null; requested_by: string | null; requested_by_name: string | null; requested_at: string };

function Row({ c, superAdmin, canWithdraw }: { c: PendingChange; superAdmin: boolean; canWithdraw: boolean }) {
  const [note, setNote] = useState('');
  const [s, setS] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="font-medium">{c.kind === 'margin_cost' ? <Link className="hover:underline" href={`/margins/${c.entity_id}`}>{c.label}</Link> : c.label}</span>
      <span>{c.summary}</span>
      {/* PRD-29 AC2: why it was asked for */}
      {c.reason && <span className="rounded bg-amber-50 px-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Reason: {c.reason}</span>}
      <span className="text-xs text-slate-500">asked by {c.requested_by_name ?? '—'}, {new Date(c.requested_at).toLocaleDateString('en-GB')}</span>
      {s?.ok ? <span className="text-emerald-600">{s.status}</span> : (
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {superAdmin && <input className="input w-48" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />}
          {superAdmin && <button type="button" className="btn" disabled={pending} onClick={() => start(async () => setS(await decidePriceChange(c.id, true, note)))}>Approve</button>}
          {superAdmin && <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={pending} onClick={() => start(async () => setS(await decidePriceChange(c.id, false, note)))}>Reject</button>}
          {!superAdmin && canWithdraw && <button type="button" className="btn-ghost" disabled={pending} onClick={() => start(async () => setS(await withdrawPriceChange(c.id)))}>Withdraw</button>}
        </span>
      )}
      {s?.error && <span className="text-red-600">{s.error}</span>}
    </li>
  );
}

/** PRD-12: price changes waiting for the super admin (rate cards on the Products catalogue; costs on a margin line). */
export function PriceChanges({ changes, superAdmin, me, admin }: { changes: PendingChange[]; superAdmin: boolean; me: string; admin: boolean }) {
  if (!changes.length) return null;
  return (
    <section id="price-changes" className="card border-amber-300 dark:border-amber-700">
      <h2 className="font-medium">Price changes waiting for the super admin ({changes.length})</h2>
      <p className="text-xs text-slate-500">{superAdmin ? 'Approve to apply the new figure, or reject to keep the current one.' : 'The current figure stays until the super admin approves.'}</p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {changes.map((c) => <Row key={c.id} c={c} superAdmin={superAdmin} canWithdraw={admin || c.requested_by === me} />)}
      </ul>
    </section>
  );
}
