'use client';
import { useActionState, useState, useTransition } from 'react';
import type { Result } from '@/lib/data';
import { againstExpected, countTime, stockParts, validateCount, type InventoryRow } from '@/lib/inventory';
import { dateLabel } from '@/lib/format';
import { saveCount, saveOneCount } from '../actions';
import { CaeCode } from '@/components/CaeCode';
import { isVariantCode, VARIANT_ROW } from '@/lib/variants';

type Row = InventoryRow & { product_id: number; counted_at?: string | null; counted_by_name?: string | null };

/** INV-02/INV-07: one box per product, each with its own Save; Save all at the top and the bottom for many at once.
 *  Everything saved from this sheet is one count. The date can change; "Counted by" is the person signed in and can't. */
export function CountSheet({ rows, today, me }: { rows: Row[]; today: string; me: string }) {
  const [s, action, pending] = useActionState<Result | null, FormData>(saveCount, null);
  const [q, setQ] = useState('');
  const [date, setDate] = useState(today);
  const [vals, setVals] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState<Record<number, string>>({});      // the figure last saved for each row
  const [rowErr, setRowErr] = useState<Record<number, string | null>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [session, setSession] = useState<number | null>(null);         // this sheet's count, once a row is saved
  const [, start] = useTransition();
  const shown = rows.filter((r) => [r.name, r.cae_code, r.parent_name].some((x) => (x ?? '').toLowerCase().includes(q.trim().toLowerCase())));
  const bad = (id: number) => { const v = vals[id] ?? ''; return v === '' ? null : validateCount(v); };
  const anyBad = rows.some((r) => bad(r.product_id));

  const saveRow = (r: Row) => {
    const v = (vals[r.product_id] ?? '').trim();
    setBusy(r.product_id);
    start(async () => {
      const res = await saveOneCount(r.product_id, date, v, session);
      setBusy(null);
      if (res.error) { setRowErr((e) => ({ ...e, [r.product_id]: res.error! })); return; }
      setRowErr((e) => ({ ...e, [r.product_id]: null }));
      setSaved((x) => ({ ...x, [r.product_id]: v }));
      if (res.session) setSession(res.session);
    });
  };
  const SaveAll = () => (
    <button className="btn" disabled={pending || anyBad}>{pending ? 'Saving…' : 'Save all'}</button>
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="session" value={session ?? ''} />
      <div className="card grid gap-3 sm:grid-cols-3">
        <label><span className="label">Date of the count</span><input type="date" name="counted_on" value={date} onChange={(e) => { setDate(e.target.value); setSession(null); }} className="input" required /></label>
        <label><span className="label">Counted by</span><input value={me} readOnly className="input bg-slate-100 dark:bg-slate-800" aria-readonly /></label>
        <label><span className="label">Find a product</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to filter…" className="input" /></label>
        <p className="text-xs text-slate-500 sm:col-span-3">
          Enter the units you count and press <strong>Save</strong> on that row, or fill in many and press <strong>Save all</strong>.
          Everything saved from this page is one count. Leave a box empty for any product not counted this time: it keeps its stock.
        </p>
        <div className="flex items-center gap-3 sm:col-span-3"><SaveAll />{s?.error && <span className="text-sm text-red-600">{s.error}</span>}</div>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Product</th><th className="num">Stock now</th><th>Last counted</th><th>Counted</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const id = r.product_id, v = vals[id] ?? '', err = bad(id) ?? rowErr[id];
              const isSaved = saved[id] != null && saved[id] === v.trim();
              return (
                <tr key={id} className={shown.includes(r) ? (isVariantCode(r.cae_code) ? VARIANT_ROW : '') : 'hidden'}>
                  {/* INV-09 */}
                  <td className="whitespace-nowrap"><CaeCode code={r.cae_code} /></td>
                  <td>{r.name}</td>
                  {/* INV-13 AC6: what we expect to find, and when it was last counted, by whom */}
                  <td className="num">{(() => { const p = stockParts(r); return <><span className="font-semibold tabular-nums">{p.main ?? '—'}</span>{p.detail && <div className="whitespace-nowrap text-xs text-slate-500">{p.detail}</div>}</>; })()}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{r.counted_on ? <>{dateLabel(r.counted_on)}{countTime(r.counted_at) ? `, ${countTime(r.counted_at)}` : ''}<div>by {r.counted_by_name ?? '—'}</div></> : 'Never counted'}</td>
                  <td>
                    <div className="flex items-center gap-2">
                    <input name={`q:${id}`} value={v} inputMode="numeric" style={{ width: '6rem' }} className={`input text-right ${err ? 'border-red-500' : ''}`}
                      onChange={(e) => setVals((x) => ({ ...x, [id]: e.target.value }))}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (v.trim() !== '' && !bad(id)) saveRow(r); } }}
                      aria-label={`${r.name}: units counted`} />
                    {isSaved ? <span className="text-sm text-emerald-600">✓ Saved</span> : (
                      <button type="button" onClick={() => saveRow(r)} disabled={v.trim() === '' || !!bad(id) || busy === id}
                        className="btn-ghost whitespace-nowrap border border-slate-300 px-3 py-1 text-sm dark:border-slate-700">{busy === id ? 'Saving…' : 'Save'}</button>
                    )}
                    </div>
                    {err && <div className="text-xs text-red-600">{err}</div>}
                    {/* INV-13 AC6: the difference from stock now, as you type */}
                    {!err && v.trim() !== '' && r.stock != null && (() => { const t = againstExpected(Number(v), r.stock); return t ? <div className={`text-xs ${t === 'as expected' ? 'text-emerald-600' : 'font-medium text-amber-700 dark:text-amber-400'}`}>{t}</div> : null; })()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3">
        <SaveAll />
        {s?.error && <span className="text-sm text-red-600">{s.error}</span>}
      </div>
    </form>
  );
}
