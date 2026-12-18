'use client';
// SHP-06: what Amazon Seller Central says about a box's FBA shipment (card on the box page, chip on the Shipments list).
import { useState, useTransition } from 'react';
import { refreshAmazon } from '@/app/(app)/shipments/actions';
import type { amazonBoxView } from '@/lib/amazon';

type View = NonNullable<ReturnType<typeof amazonBoxView>>;
const TONES = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  blue: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  grey: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '');

/** AC1 / AC5 on the Shipments list: "Receiving (Amazon)", or "Manual" when the company isn't connected. */
export function AmazonChip({ v }: { v: View | null }) {
  if (!v) return null;
  if (v.manual) return <span className={`rounded px-1.5 py-0.5 text-xs ${TONES.grey}`} title={v.note}>Manual</span>;
  return <span className={`rounded px-1.5 py-0.5 text-xs ${TONES[v.tone]}`}>{v.label}</span>;
}

/** AC1–AC5 on the box page. */
export function AmazonCard({ shipmentId, amazonId, v, canRefresh, error }: {
  shipmentId: number; amazonId: string; v: View; canRefresh: boolean; error: string | null;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-medium">Amazon</h2>
        <span className="text-sm text-slate-500">{amazonId}</span>
        <AmazonChip v={v} />
        {!v.manual && canRefresh && (
          <button type="button" className="btn-ghost ml-auto border border-slate-300 text-xs dark:border-slate-700" disabled={pending}
            onClick={() => start(async () => { const r = await refreshAmazon(shipmentId); setMsg(r.error ?? r.status ?? null); })}>
            {pending ? 'Checking…' : 'Check Amazon now'}
          </button>
        )}
      </div>
      {v.manual ? <p className="mt-1 text-sm text-slate-500">{v.note}</p> : (
        <div className="mt-2 text-sm">
          {v.units && <div><span className="text-slate-500">Units</span> {v.units}</div>}
          {v.fromAmazon && <div className="text-emerald-700 dark:text-emerald-400">Received from Amazon&apos;s figures: add a remark for anything short.</div>}
          {v.checked_at
            ? <div className="text-xs text-slate-500">Last updated from Amazon {when(v.checked_at)}; checked again every hour while someone is looking, and daily.</div>
            : <div className="text-xs text-slate-500">Not checked yet{canRefresh ? ': press Check Amazon now' : ''}.</div>}
          {error && <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">Amazon last refused: {error} You can still receive the box by hand.</div>}
        </div>
      )}
      {msg && <p className="mt-1 text-xs text-slate-500">{msg}</p>}
    </section>
  );
}
