'use client';
import { useEffect, useRef, useState } from 'react';
import { GROUP_COMPANIES, GROUP_NAME, type GroupCompany } from '@/lib/sales';

type Point = { month: string; group: number | null; entered: number; lastYearGroup: number | null; companies: Record<GroupCompany, number | null> };
const mon = (iso: string, long = false) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });
const gbp = (n: number) => `£${Math.round(n).toLocaleString('en-GB')}`;
/** colour follows the company, never its place in the list (validated palette slots 1–7) */
export const COMPANY_COLOUR: Record<GroupCompany, string> = {
  CMR: 'var(--series-1)', ARC: 'var(--series-2)', YD: 'var(--series-3)', GOE: 'var(--series-4)',
  GOA: 'var(--series-5)', GEN: 'var(--series-6)', ALS: 'var(--series-7)',
};
function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10) * p;
}

/** SAL-03 AC3: Caemora Group's sales per month (always shown), the same months last year (dashed), and any companies ticked. */
export function SalesChart({ data, names, showLastYear }: { data: Point[]; names: Record<string, string>; showLastYear: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const [picked, setPicked] = useState<GroupCompany[]>([]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const toggle = (c: GroupCompany) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  const lines = [
    { key: 'group', label: GROUP_NAME, colour: 'var(--chart-ink)', width: 2.5, dash: undefined as string | undefined, get: (d: Point) => d.group },
    ...(showLastYear ? [{ key: 'ly', label: `${GROUP_NAME}, same month last year`, colour: 'var(--chart-ink)', width: 1.5, dash: '5 4', get: (d: Point) => d.lastYearGroup }] : []),
    ...GROUP_COMPANIES.filter((c) => picked.includes(c)).map((c) => ({ key: c, label: names[c] ?? c, colour: COMPANY_COLOUR[c], width: 2, dash: undefined, get: (d: Point) => d.companies[c] })),
  ];
  const any = data.some((d) => d.group != null || d.lastYearGroup != null);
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
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <legend className="sr-only">Companies to add to the chart</legend>
        <span className="text-xs text-slate-500">Add to the chart:</span>
        {GROUP_COMPANIES.map((c) => (
          <label key={c} className="flex items-center gap-1.5">
            <input type="checkbox" checked={picked.includes(c)} onChange={() => toggle(c)} />
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: COMPANY_COLOUR[c] }} />{names[c] ?? c}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
        {lines.map((l) => (
          <span key={l.key} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke={l.colour} strokeWidth={l.width} strokeDasharray={l.dash} /></svg>{l.label}
          </span>
        ))}
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: 'var(--chart-ink)' }} />not every company entered</span>
      </div>
      {!any ? <p className="py-8 text-center text-sm text-slate-500">No sales entered for this period yet</p> : (
        <div ref={box} className="relative" onMouseLeave={() => setActive(null)}>
          <svg width={width} height={H} role="img" aria-label={`${GROUP_NAME} sales per month`} className="block">
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={left} x2={width - right} y1={y(f * max)} y2={y(f * max)} stroke="var(--chart-grid)" strokeWidth={1} />
                <text x={left - 6} y={y(f * max)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">{gbp(f * max)}</text>
              </g>
            ))}
            {tickIdx.map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor={data.length === 1 ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize={11} fill="var(--chart-text)">{mon(data[i].month)}</text>
            ))}
            {active != null && <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--chart-text)" strokeWidth={1} strokeDasharray="3 3" />}
            {[...lines].reverse().map((l) => path(l.get).map((p, i) => <path key={`${l.key}${i}`} d={p} fill="none" stroke={l.colour} strokeWidth={l.width} strokeDasharray={l.dash} strokeLinejoin="round" strokeLinecap="round" />))}
            {lines.filter((l) => !l.dash).map((l) => data.map((d, i) => {
              const v = l.get(d);
              if (v == null) return null;
              const partial = l.key === 'group' && d.entered < GROUP_COMPANIES.length;
              if (data.length > 24 && !partial && active !== i) return null;
              return <circle key={`${l.key}${d.month}`} cx={x(i)} cy={y(v)} r={active === i ? 4.5 : partial ? 4 : 3}
                fill={partial ? 'var(--chart-surface, #fff)' : l.colour} stroke={l.colour} strokeWidth={partial ? 2 : 0} />;
            }))}
            {data.map((d, i) => (
              <rect key={`hit${d.month}`} x={x(i) - hit / 2} y={top} width={hit} height={plotH + bottom} fill="transparent" tabIndex={0}
                aria-label={`${mon(d.month, true)}: ${GROUP_NAME} ${d.group == null ? 'not entered' : `${gbp(d.group)}, ${d.entered} of ${GROUP_COMPANIES.length} companies entered`}`}
                onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)} />
            ))}
          </svg>
          {a && active != null && (
            <div className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
              style={{ left: Math.min(Math.max(x(active) - 115, 0), width - 230), top: 0, width: 230 }}>
              <div className="text-xs text-slate-500">{mon(a.month, true)}</div>
              {lines.map((l) => (
                <div key={l.key} className="flex justify-between gap-2 tabular-nums">
                  <span className="truncate">{l.label}</span><span className="font-semibold">{l.get(a) == null ? '—' : gbp(l.get(a)!)}</span>
                </div>
              ))}
              <div className="text-xs text-slate-500">{a.entered} of {GROUP_COMPANIES.length} companies entered</div>
            </div>
          )}
        </div>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-slate-500">Show the figures</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Month</th><th className="num">{GROUP_NAME}</th>{showLastYear && <th className="num">Last year</th>}
              {GROUP_COMPANIES.map((c) => <th key={c} className="num">{names[c] ?? c}</th>)}</tr></thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.month}>
                  <td className="whitespace-nowrap">{mon(d.month, true)}</td>
                  <td className="num font-medium">{d.group == null ? '—' : gbp(d.group)}{d.group != null && d.entered < GROUP_COMPANIES.length && <div className="text-xs font-normal text-amber-600">{d.entered} of {GROUP_COMPANIES.length} entered</div>}</td>
                  {showLastYear && <td className="num">{d.lastYearGroup == null ? '—' : gbp(d.lastYearGroup)}</td>}
                  {GROUP_COMPANIES.map((c) => <td key={c} className="num">{d.companies[c] == null ? '—' : gbp(d.companies[c]!)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
