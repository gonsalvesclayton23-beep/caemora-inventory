'use client';
import { useEffect, useRef, useState } from 'react';
import type { DispatchDay } from '@/lib/dispatch';

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function niceMax(v: number) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** DSP-02: MFN orders dispatched per day, last 30 days. One line; a day not entered is a gap. Hover or tap a day for its figure and note. */
export function DispatchChart({ data }: { data: DispatchDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!data.some((d) => d.orders != null)) return <p className="py-8 text-center text-sm text-slate-500">No dispatch figures entered yet</p>;

  const H = 200, top = 12, bottom = 26, left = 40, right = 10;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(...data.map((d) => d.orders ?? 0)));
  const step = plotW / (data.length - 1);
  const x = (i: number) => left + i * step;
  const y = (v: number) => top + plotH - (v / max) * plotH;
  // the line breaks where a day was not entered
  const segments: string[] = [];
  let cur = '';
  data.forEach((d, i) => {
    if (d.orders == null) { if (cur) segments.push(cur); cur = ''; return; }
    cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.orders).toFixed(1)}`;
  });
  if (cur) segments.push(cur);
  const a = active != null ? data[active] : null;

  return (
    <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
      <svg width={width} height={H} role="img" aria-label="MFN orders dispatched per day, last 30 days" className="block">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{Math.round(f * max)}</text>
          </g>
        ))}
        {data.map((d, i) => ((i % 7 === 0 && data.length - 1 - i >= 4) || i === data.length - 1) && (
          <text key={d.day} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize={11} fill="var(--chart-text)">{short(d.day)}</text>
        ))}
        {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--chart-text)" strokeWidth={1} strokeDasharray="3 3" />}
        {segments.map((p, i) => <path key={i} d={p} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {data.map((d, i) => d.orders != null && (
          <circle key={d.day} cx={x(i)} cy={y(d.orders)} r={active === i ? 5 : d.note ? 4 : 2.5} fill={d.note ? 'var(--series-2)' : 'var(--series-1)'} stroke="var(--chart-surface, #fff)" strokeWidth={active === i ? 2 : 0} />
        ))}
        {data.map((d, i) => (
          <rect key={`hit${d.day}`} x={x(i) - step / 2} y={top} width={step} height={plotH + bottom} fill="transparent" tabIndex={0}
            aria-label={`${long(d.day)}: ${d.orders == null ? 'not entered' : `${d.orders} orders`}${d.note ? `, note: ${d.note}` : ''}`}
            onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} />
        ))}
      </svg>
      {a && active != null && (
        <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
          style={{ left: Math.min(Math.max(x(active) - 90, 0), width - 180), top: 0, width: 180 }}>
          <div className="text-xs text-slate-500">{long(a.day)}</div>
          <div className="font-semibold tabular-nums">{a.orders == null ? 'Not entered' : `${a.orders} orders`}</div>
          {a.note && <div className="text-xs text-slate-600 dark:text-slate-300">{a.note}</div>}
        </div>
      )}
      <p className="mt-1 text-xs text-slate-500">Orange dots have a note. A gap means the day wasn&apos;t entered.</p>
    </div>
  );
}
