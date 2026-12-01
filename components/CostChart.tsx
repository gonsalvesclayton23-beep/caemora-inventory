'use client';
import { useEffect, useRef, useState } from 'react';

type Point = { month: string; total: number | null; salaries: number | null; other: number | null; lastYearTotal: number | null };
const mon = (iso: string, long = false) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
// OPX-04: £ or ₹ (₹ grouped the Indian way: ₹1,08,000)
const fmt = (cur: 'GBP' | 'INR') => (n: number) => (cur === 'INR' ? `₹${Math.round(n).toLocaleString('en-IN')}` : `£${Math.round(n).toLocaleString('en-GB')}`);
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10) * p;
}

/** OPX-03 AC3: operating cost per month: the total (always), salaries, everything else, and the total a year earlier (dashed). */
export function CostChart({ data, showLastYear, currency = 'GBP', highlight }: { data: Point[]; showLastYear: boolean; currency?: 'GBP' | 'INR'; highlight?: string }) {
  const gbp = fmt(currency);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const lines = [
    { key: 'total', label: 'Total operating cost', colour: 'var(--chart-ink)', w: 2.5, dash: undefined as string | undefined, get: (d: Point) => d.total },
    { key: 'salaries', label: 'Salaries', colour: 'var(--series-1)', w: 2, dash: undefined, get: (d: Point) => d.salaries },
    { key: 'other', label: 'All other costs', colour: 'var(--series-2)', w: 2, dash: undefined, get: (d: Point) => d.other },
    ...(showLastYear ? [{ key: 'ly', label: 'Total, same month last year', colour: 'var(--chart-ink)', w: 1.5, dash: '5 4', get: (d: Point) => d.lastYearTotal }] : []),
  ];
  const any = data.some((d) => d.total != null || d.lastYearTotal != null);
  const H = 240, top = 12, bottom = 26, left = 58, right = 12;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(0, ...data.flatMap((d) => lines.map((l) => l.get(d) ?? 0))));
  const step = data.length > 1 ? plotW / (data.length - 1) : 0;
  const x = (i: number) => left + (data.length > 1 ? i * step : plotW / 2);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const path = (get: (d: Point) => number | null) => {
    const segs: string[] = []; let cur = '';
    data.forEach((d, i) => { const v = get(d); if (v == null) { if (cur) segs.push(cur); cur = ''; return; } cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; });
    if (cur) segs.push(cur);
    return segs;
  };
  const ticks = Math.min(7, data.length);
  const tickIdx = [...new Set(Array.from({ length: ticks }, (_, i) => Math.round((i * (data.length - 1)) / Math.max(1, ticks - 1))))];
  const a = active != null ? data[active] : null;
  const hit = data.length > 1 ? step : plotW;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
        {lines.map((l) => (
          <span key={l.key} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke={l.colour} strokeWidth={l.w} strokeDasharray={l.dash} /></svg>{l.label}
          </span>
        ))}
      </div>
      {!any ? <p className="py-8 text-center text-sm text-slate-500">No costs entered for this period yet</p> : (
        <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
          <svg width={width} height={H} role="img" aria-label={`Operating cost per month, in ${currency === 'INR' ? 'rupees' : 'pounds'}`} className="block">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" strokeWidth={1} />
                <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{gbp(f * max)}</text>
              </g>
            ))}
            {tickIdx.map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor={data.length === 1 ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize={11} fill="var(--chart-text)">{mon(data[i].month)}</text>
            ))}
            {highlight && data.findIndex((d) => d.month === highlight) >= 0 && (() => { const i = data.findIndex((d) => d.month === highlight);
              const w = Math.max(hit, 16), x0 = Math.max(left, x(i) - w / 2), x1 = Math.min(width - right, x(i) + w / 2);
              return <rect x={x0} y={top} width={Math.max(0, x1 - x0)} height={plotH} fill="var(--chart-grid)" opacity={0.6} />; })()}
            {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--chart-text)" strokeWidth={1} strokeDasharray="3 3" />}
            {[...lines].reverse().map((l) => path(l.get).map((p, i) => <path key={`${l.key}${i}`} d={p} fill="none" stroke={l.colour} strokeWidth={l.w} strokeDasharray={l.dash} strokeLinejoin="round" strokeLinecap="round" />))}
            {lines.filter((l) => !l.dash).map((l) => data.map((d, i) => {
              const v = l.get(d);
              if (v == null || (data.length > 24 && active !== i)) return null;
              return <circle key={`${l.key}${d.month}`} cx={x(i)} cy={y(v)} r={active === i ? 4.5 : 3} fill={l.colour} />;
            }))}
            {data.map((d, i) => (
              <rect key={`hit${d.month}`} x={x(i) - hit / 2} y={top} width={hit} height={plotH + bottom} fill="transparent" tabIndex={0}
                aria-label={`${mon(d.month, true)}: ${d.total == null ? 'nothing entered' : `total ${gbp(d.total)}, salaries ${gbp(d.salaries ?? 0)}, other ${gbp(d.other ?? 0)}`}`}
                onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} />
            ))}
          </svg>
          {a && active != null && (
            <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
              style={{ left: Math.min(Math.max(x(active) - 110, 0), width - 220), top: 0, width: 220 }}>
              <div className="text-xs text-slate-500">{mon(a.month, true)}</div>
              {lines.map((l) => <div key={l.key} className="flex justify-between gap-2 tabular-nums"><span className="truncate">{l.label}</span><span className="font-semibold">{l.get(a) == null ? '—' : gbp(l.get(a)!)}</span></div>)}
            </div>
          )}
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-slate-500">Show the figures</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Month</th><th className="num">Total</th><th className="num">Salaries</th><th className="num">Other</th>{showLastYear && <th className="num">Last year</th>}</tr></thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.month}><td className="whitespace-nowrap">{mon(d.month, true)}</td><td className="num font-medium">{d.total == null ? '—' : gbp(d.total)}</td>
                  <td className="num">{d.salaries == null ? '—' : gbp(d.salaries)}</td><td className="num">{d.other == null ? '—' : gbp(d.other)}</td>
                  {showLastYear && <td className="num">{d.lastYearTotal == null ? '—' : gbp(d.lastYearTotal)}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
