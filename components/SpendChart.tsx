'use client';
import { useEffect, useRef, useState } from 'react';
import type { SpendPoint } from '@/lib/spend';

const mon = (iso: string, long = false) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
const fmt = (cur: 'INR' | 'GBP', n: number) => (cur === 'INR' ? `₹${Math.round(n).toLocaleString('en-IN')}` : `£${Math.round(n).toLocaleString('en-GB')}`);
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10) * p;
}

/** REC-14 AC1/AC2: purchases per month, one chart for ₹ and one for £ (their scales differ): a bar for what was bought, its
 *  paid part filled in; the chosen month is outlined. Hover or tap a bar for the figures; the table has them all. */
export function SpendChart({ data, highlight }: { data: SpendPoint[]; highlight?: string }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: 'var(--series-1)', opacity: 0.35 }} />Bought</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: 'var(--series-1)' }} />Paid</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="In rupees (₹)" cur="INR" data={data} get={(d) => [d.inr, d.paidInr]} highlight={highlight} />
        <Bars title="In pounds (£)" cur="GBP" data={data} get={(d) => [d.gbp, d.paidGbp]} highlight={highlight} />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-slate-500">Show the figures</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Month</th><th className="num">Bought ₹</th><th className="num">Paid ₹</th><th className="num">Bought £</th><th className="num">Paid £</th></tr></thead>
            <tbody>{[...data].reverse().map((d) => (
              <tr key={d.month}><td className="whitespace-nowrap">{mon(d.month, true)}</td><td className="num">{fmt('INR', d.inr)}</td><td className="num">{fmt('INR', d.paidInr)}</td>
                <td className="num">{fmt('GBP', d.gbp)}</td><td className="num">{fmt('GBP', d.paidGbp)}</td></tr>))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Bars({ title, cur, data, get, highlight }: { title: string; cur: 'INR' | 'GBP'; data: SpendPoint[]; get: (d: SpendPoint) => [number, number]; highlight?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(420);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 200, top = 10, bottom = 24, left = 64, right = 8;
  const plotW = width - left - right, plotH = H - top - bottom;
  const max = niceMax(Math.max(0, ...data.map((d) => get(d)[0])));
  const slot = plotW / Math.max(1, data.length), bw = Math.min(46, slot * 0.62);
  const y = (v: number) => top + plotH - (v / max) * plotH;
  const total = data.reduce((t, d) => t + get(d)[0], 0);
  const a = active != null ? data[active] : null;
  return (
    <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm"><span className="font-medium">{title}</span><span className="tabular-nums text-slate-500">{fmt(cur, total)} in all</span></div>
      <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
        <svg width={width} height={H} role="img" aria-label={`Purchases per month ${title}`} className="block">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" />
              <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{fmt(cur, f * max)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const [bought, paid] = get(d);
            const x = left + i * slot + (slot - bw) / 2;
            const on = d.month === highlight;
            return (
              <g key={d.month} tabIndex={0} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}
                aria-label={`${mon(d.month, true)}: bought ${fmt(cur, bought)}, paid ${fmt(cur, paid)}`}>
                <rect x={left + i * slot} y={top} width={slot} height={plotH + bottom} fill="transparent" />
                <rect x={x} y={y(bought)} width={bw} height={Math.max(0, top + plotH - y(bought))} rx={3} fill="var(--series-1)" opacity={0.35}
                  stroke={on ? 'var(--chart-ink)' : 'none'} strokeWidth={on ? 1.5 : 0} />
                <rect x={x} y={y(paid)} width={bw} height={Math.max(0, top + plotH - y(paid))} rx={3} fill="var(--series-1)" />
                {(data.length <= 12 || i % 2 === 0) && <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize={11} fontWeight={on ? 700 : 400} fill="var(--chart-text)">{mon(d.month)}</text>}
              </g>
            );
          })}
        </svg>
        {a && active != null && (
          <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
            style={{ left: Math.min(Math.max(left + active * slot + slot / 2 - 90, 0), width - 180), top: 0, width: 180 }}>
            <div className="text-xs text-slate-500">{mon(a.month, true)}</div>
            <div className="flex justify-between tabular-nums"><span>Bought</span><b>{fmt(cur, get(a)[0])}</b></div>
            <div className="flex justify-between tabular-nums"><span>Paid</span><b>{fmt(cur, get(a)[1])}</b></div>
            <div className="flex justify-between tabular-nums"><span>Left</span><b>{fmt(cur, get(a)[0] - get(a)[1])}</b></div>
          </div>
        )}
      </div>
    </div>
  );
}
