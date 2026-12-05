'use client';
import { useEffect, useRef, useState } from 'react';
import { linePath } from './salesLine';

type Series = { key: string; vendor_name: string; currency: string; points: { month: string; per_kg: number | null; boxes: number }[] };
const COLOURS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'];
const mon = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const fmt = (c: string, n: number) => `${c === 'GBP' ? '£' : '₹'}${Math.round(n).toLocaleString(c === 'GBP' ? 'en-GB' : 'en-IN')}`;
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10) * p;
}

/** SUP-01: each supplier's median courier per kg per month (one line per supplier and currency). Spreading the courier over
 *  products can't move this line; a real change in the courier's rate does. */
export function PerKgChart({ series }: { series: Series[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (!series.length) return <p className="py-8 text-center text-sm text-slate-500">No boxes with courier in this period</p>;
  const months = series[0].points.map((p) => p.month);
  const cur = series[0].currency;
  const H = 240, top = 12, bottom = 26, left = 58, right = 12;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.per_kg ?? 0))));
  const step = months.length > 1 ? plotW / (months.length - 1) : 0;
  const x = (i: number) => left + (months.length > 1 ? i * step : plotW / 2);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const ticks = [...new Set(Array.from({ length: Math.min(7, months.length) }, (_, i) => Math.round((i * (months.length - 1)) / Math.max(1, Math.min(7, months.length) - 1))))];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
        {series.map((s, i) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke={COLOURS[i % COLOURS.length]} strokeWidth={2.5} /></svg>{s.vendor_name} ({s.currency === 'GBP' ? '£' : '₹'}/kg)
          </span>
        ))}
      </div>
      <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
        <svg width={width} height={H} role="img" aria-label="Courier per kg per month, median of the month's boxes" className="block">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" strokeWidth={1} />
              <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{fmt(cur, f * max)}</text>
            </g>
          ))}
          {ticks.map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === months.length - 1 ? 'end' : 'middle'} fontSize={11} fill="var(--chart-text)">{mon(months[i])}</text>)}
          {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--chart-text)" strokeWidth={1} strokeDasharray="3 3" />}
          {series.map((s, si) => linePath(s.points.map((p) => p.per_kg), x, y).map((d, j) => (
            <path key={`${s.key}${j}`} d={d} fill="none" stroke={COLOURS[si % COLOURS.length]} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          )))}
          {series.map((s, si) => s.points.map((p, i) => p.per_kg == null ? null : (
            <circle key={`${s.key}${p.month}`} cx={x(i)} cy={y(p.per_kg)} r={active === i ? 4.5 : 3} fill={COLOURS[si % COLOURS.length]} />
          )))}
          {months.map((m, i) => (
            <rect key={m} x={x(i) - Math.max(step, 16) / 2} y={top} width={Math.max(step, 16)} height={plotH} fill="transparent"
              onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} tabIndex={0} aria-label={mon(m)} />
          ))}
        </svg>
        {active != null && (
          <div className="pointer-events-none absolute top-2 rounded-lg border border-slate-200 bg-white p-2 text-xs shadow dark:border-slate-700 dark:bg-slate-900"
            style={{ left: Math.min(Math.max(0, x(active) - 80), width - 180) }}>
            <div className="font-medium">{mon(months[active])}</div>
            {series.map((s) => { const p = s.points[active]; return <div key={s.key}>{s.vendor_name}: {p.per_kg == null ? 'no boxes' : `${fmt(s.currency, p.per_kg)}/kg (${p.boxes} box${p.boxes === 1 ? '' : 'es'})`}</div>; })}
          </div>
        )}
      </div>
    </div>
  );
}
