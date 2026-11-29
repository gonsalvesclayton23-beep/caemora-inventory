'use client';
import { useEffect, useRef, useState } from 'react';
import type { DispatchDay } from '@/lib/dispatch';

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const n0 = (v: number) => v.toLocaleString('en-GB');
function niceMax(v: number) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10) * p;
}
const SERIES = [
  { key: 'orders' as const, label: 'Orders', color: 'var(--series-1)' },
  { key: 'units' as const, label: 'Units', color: 'var(--series-2)' },
];

/** DSP-02/DSP-04: merchant fulfilled orders and units dispatched, one point per day (or per week for long periods).
 *  Two lines on one scale; a day not entered is a gap. Hover or tap for the figures and note; the figures are also in a table. */
export function DispatchChart({ data, bucket = 'day' }: { data: DispatchDay[]; bucket?: 'day' | 'week' }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!data.some((d) => d.orders != null)) return <p className="py-8 text-center text-sm text-slate-500">Nothing entered for this period yet</p>;

  const when = (d: DispatchDay) => (bucket === 'week' ? `Week of ${short(d.day)}` : long(d.day));
  const H = 220, top = 12, bottom = 26, left = 44, right = 10;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.orders ?? 0, d.units ?? 0))));
  const step = data.length > 1 ? plotW / (data.length - 1) : plotW;
  const x = (i: number) => left + (data.length > 1 ? i * step : plotW / 2);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const dots = data.length <= 45;
  // a line breaks where a day (or week) has no figure
  const path = (k: 'orders' | 'units') => {
    const segs: string[] = []; let cur = '';
    data.forEach((d, i) => {
      const v = d[k];
      if (v == null) { if (cur) segs.push(cur); cur = ''; return; }
      cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    if (cur) segs.push(cur);
    return segs;
  };
  const ticks = Math.min(6, data.length);
  const tickIdx = [...new Set(Array.from({ length: ticks }, (_, i) => Math.round((i * (data.length - 1)) / Math.max(1, ticks - 1))))];
  const a = active != null ? data[active] : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />{s.label}</span>
        ))}
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: 'var(--series-1)' }} />has a note</span>
      </div>
      <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
        <svg width={width} height={H} role="img" aria-label={`Merchant fulfilled orders and units dispatched per ${bucket}`} className="block">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" strokeWidth={1} />
              <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{n0(Math.round(f * max))}</text>
            </g>
          ))}
          {tickIdx.map((i) => (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize={11} fill="var(--chart-text)">{short(data[i].day)}</text>
          ))}
          {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--chart-text)" strokeWidth={1} strokeDasharray="3 3" />}
          {SERIES.map((s) => path(s.key).map((p, i) => <path key={`${s.key}${i}`} d={p} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />))}
          {SERIES.map((s) => data.map((d, i) => {
            const v = d[s.key];
            if (v == null) return null;
            const ring = s.key === 'orders' && !!d.note;
            if (!dots && !ring && active !== i) return null;
            return <circle key={`${s.key}${d.day}`} cx={x(i)} cy={y(v)} r={active === i ? 4.5 : ring ? 4 : 2.5}
              fill={ring ? 'var(--chart-surface, #fff)' : s.color} stroke={s.color} strokeWidth={ring ? 2 : 0} />;
          }))}
          {data.map((d, i) => (
            <rect key={`hit${d.day}`} x={x(i) - step / 2} y={top} width={step} height={plotH + bottom} fill="transparent" tabIndex={0}
              aria-label={`${when(d)}: ${d.orders == null ? 'not entered' : `${d.orders} orders, ${d.units == null ? 'units not entered' : `${d.units} units`}`}${d.note ? `, note: ${d.note}` : ''}`}
              onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} />
          ))}
        </svg>
        {a && active != null && (
          <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
            style={{ left: Math.min(Math.max(x(active) - 100, 0), width - 200), top: 0, width: 200 }}>
            <div className="text-xs text-slate-500">{when(a)}</div>
            {a.orders == null ? <div className="font-semibold">Not entered</div> : (
              <>
                <div className="flex justify-between tabular-nums"><span>Orders</span><span className="font-semibold">{n0(a.orders)}</span></div>
                <div className="flex justify-between tabular-nums"><span>Units</span><span className="font-semibold">{a.units == null ? '—' : n0(a.units)}</span></div>
                {a.units != null && a.orders > 0 && <div className="flex justify-between text-xs text-slate-500 tabular-nums"><span>Units per order</span><span>{(a.units / a.orders).toFixed(2)}</span></div>}
              </>
            )}
            {a.note && <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.note}</div>}
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs text-slate-500">Show the figures · a gap means nothing was entered</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="table">
            <thead><tr><th>{bucket === 'week' ? 'Week of' : 'Day'}</th><th className="num">Orders</th><th className="num">Units</th><th className="num">Units per order</th><th>Note</th></tr></thead>
            <tbody>
              {[...data].reverse().filter((d) => d.orders != null).map((d) => (
                <tr key={d.day}><td className="whitespace-nowrap">{short(d.day)}</td><td className="num">{n0(d.orders!)}</td><td className="num">{d.units == null ? '—' : n0(d.units)}</td>
                  <td className="num">{d.units != null && d.orders ? (d.units / d.orders).toFixed(2) : '—'}</td><td className="text-xs">{d.note ?? ''}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
