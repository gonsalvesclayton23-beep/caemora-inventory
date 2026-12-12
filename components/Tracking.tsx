'use client';
// SHP-15: the carrier's live status for a box (card on the box page, chip on the Shipments list).
import { useState, useTransition } from 'react';
import { refreshTracking } from '@/app/(app)/shipments/actions';
import { deliveredNotReceived, statusLabel, statusTone, trackingLink, type TrackEvent } from '@/lib/tracking';

export interface TrackingRow {
  tracking_no: string; carrier: string | null; status: string; last_event: string | null; last_location: string | null;
  last_event_at: string | null; delivered_at: string | null; events: TrackEvent[]; error: string | null; checked_at: string;
}

const TONES = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  blue: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
  grey: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '');

/** AC3: on the Shipments list. "Delivered, not received yet" when the carrier has delivered it but the box isn't received. */
export function TrackingChip({ t, boxStatus }: { t: Pick<TrackingRow, 'status' | 'carrier'> | null; boxStatus: string }) {
  if (!t) return null;
  if (deliveredNotReceived({ status: boxStatus, tracking_status: t.status })) {
    return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${TONES.amber}`}>Delivered, not received yet</span>;
  }
  return <span className={`rounded px-1.5 py-0.5 text-xs ${TONES[statusTone(t.status)]}`}>{t.carrier ? `${t.carrier}: ` : ''}{statusLabel(t.status)}</span>;
}

/** AC1/AC2/AC4: on the box page. */
export function TrackingCard({ shipmentId, trackingNo, t, boxStatus, enabled, canRefresh }: {
  shipmentId: number; trackingNo: string; t: TrackingRow | null; boxStatus: string; enabled: boolean; canRefresh: boolean;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-medium">Tracking</h2>
        <a href={trackingLink(t?.carrier, trackingNo)} target="_blank" rel="noreferrer" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">{trackingNo} ↗</a>
        {t && <TrackingChip t={t} boxStatus={boxStatus} />}
        {enabled && canRefresh && (
          <button type="button" className="btn-ghost ml-auto border border-slate-300 text-xs dark:border-slate-700" disabled={pending}
            onClick={() => start(async () => { const r = await refreshTracking(shipmentId); setMsg(r.error ?? r.status ?? null); })}>
            {pending ? 'Checking…' : 'Refresh'}
          </button>
        )}
      </div>
      {!enabled && <p className="mt-1 text-sm text-slate-500">Live tracking isn&apos;t switched on yet (an admin adds the 17TRACK key in Vercel). The link opens the carrier&apos;s own tracking.</p>}
      {enabled && !t && <p className="mt-1 text-sm text-slate-500">Waiting for the first update from the carrier{canRefresh ? '; press Refresh to check now' : ''}.</p>}
      {t && (
        <div className="mt-2 text-sm">
          {t.carrier && <div><span className="text-slate-500">Carrier</span> {t.carrier}</div>}
          {t.status === 'delivered' && t.delivered_at && <div className="font-medium text-emerald-700 dark:text-emerald-400">Delivered {when(t.delivered_at)}</div>}
          {t.last_event && <div><span className="text-slate-500">Latest</span> {t.last_event}{t.last_location ? `, ${t.last_location}` : ''}{t.last_event_at ? ` · ${when(t.last_event_at)}` : ''}</div>}
          {t.error && !t.last_event && <div className="text-slate-500">{t.error}</div>}
          {deliveredNotReceived({ status: boxStatus, tracking_status: t.status }) && <div className="mt-1 text-amber-700 dark:text-amber-400">The carrier says it was delivered: count it and mark the box received.</div>}
          <div className="text-xs text-slate-500">Checked {when(t.checked_at)}; checked again every 4 hours until delivered.</div>
          {t.events?.length > 0 && (
            <div className="mt-2">
              <button type="button" className="text-xs text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} all {t.events.length} updates</button>
              {open && (
                <ol className="mt-1 space-y-1 border-l border-slate-200 pl-3 text-xs dark:border-slate-700">
                  {t.events.map((e, i) => <li key={i}><span className="text-slate-500">{when(e.at)}</span> {e.description}{e.location ? `, ${e.location}` : ''}</li>)}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
      {msg && <p className="mt-1 text-xs text-slate-500">{msg}</p>}
    </section>
  );
}
