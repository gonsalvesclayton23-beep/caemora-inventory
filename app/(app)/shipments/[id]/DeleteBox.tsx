'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { cancelBoxDeletion, decideBoxDeletion, requestBoxDeletion } from '../actions';

type Pending = { id: number; reason: string; requested_by: string | null; requested_by_name: string | null; requested_at: string } | null;

/** SHP-09: a box is never deleted straight away. Anyone who edits asks, with a reason; the super admin approves or rejects.
 *  The person who asked (or an admin) can withdraw it while it waits. */
export function DeleteBox({ shipmentId, label, pending, me }: {
  shipmentId: number; label: string; pending: Pending; me: { id: string; superAdmin: boolean; admin: boolean };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [s, setS] = useState<Result | null>(null);
  const [busy, start] = useTransition();
  const done = (r: Result & { deleted?: boolean }) => {
    setS(r);
    if (r.ok && r.deleted) router.push(`/shipments?deleted=${encodeURIComponent(label)}`);
    else if (r.ok) router.refresh();
  };
  const msg = s && (s.error ? <span className="text-sm text-red-600">{s.error}</span> : <span className="text-sm text-emerald-600">{s.status}</span>);

  if (pending) {
    const when = new Date(pending.requested_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' });
    return (
      <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        <p><strong>Deletion requested</strong> by {pending.requested_by_name ?? 'someone'} on {when}: “{pending.reason}”.
          {me.superAdmin ? ' Approve to delete the box (its purchase lines stay, no longer in a box), or reject to keep it.' : ' Waiting for the super admin.'}</p>
        <div className="flex flex-wrap items-center gap-2">
          {me.superAdmin && (
            <>
              <input className="input max-w-xs" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button type="button" className="btn bg-red-600 hover:bg-red-700" disabled={busy}
                onClick={() => start(async () => done(await decideBoxDeletion(pending.id, true, note, shipmentId)))}>Approve: delete box</button>
              <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={busy}
                onClick={() => start(async () => done(await decideBoxDeletion(pending.id, false, note, shipmentId)))}>Reject: keep it</button>
            </>
          )}
          {(pending.requested_by === me.id || me.admin) && !me.superAdmin && (
            <button type="button" className="btn-ghost border border-slate-300 dark:border-slate-700" disabled={busy}
              onClick={() => start(async () => done(await cancelBoxDeletion(pending.id, shipmentId)))}>Withdraw request</button>
          )}
          {msg}
        </div>
      </section>
    );
  }
  return (
    <div className="space-y-2">
      {!open ? (
        <button type="button" className="text-sm text-red-600 hover:underline" onClick={() => setOpen(true)}>Delete box…</button>
      ) : (
        <div className="space-y-2 rounded-lg border border-red-300 p-3 text-sm dark:border-red-900">
          <p>{me.superAdmin ? 'This deletes the box now. Its purchase lines stay, no longer in a box.' : 'Deleting a box needs the super admin’s approval. They will get it as a to-do.'}</p>
          <label className="block"><span className="label">Reason *</span>
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. created twice by mistake" /></label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn bg-red-600 hover:bg-red-700" disabled={busy || !reason.trim()}
              onClick={() => start(async () => done(await requestBoxDeletion(shipmentId, reason)))}>{me.superAdmin ? 'Delete box' : 'Ask to delete'}</button>
            <button type="button" className="btn-ghost" onClick={() => { setOpen(false); setS(null); }}>Cancel</button>
            {msg}
          </div>
        </div>
      )}
    </div>
  );
}
