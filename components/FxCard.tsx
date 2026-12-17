'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { compareWithWise, paymentRates, rateCheck, rateLine } from '@/lib/fx';

interface Point { date: string; inrPerGbp: number }
interface RupeePayment { id: number; amount: number; amount_gbp: number; paid_on: string | null; reference: string | null; vendor: string | null }

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const gbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** UI-04: today's £→₹ rate, next to this month's Wise rate; click for the last 30 days.
 *  FX-03: the Wise rate reads "£1 = ₹…", says where it comes from, and is called out when it can't be right. */
export function FxCard({ latest, label, updated, wise, wiseMonth, history, wiseSource = null, wisePayments = null, canFix = false }: {
  latest: Point | null; label: string; updated: string | null; wise: number | null; wiseMonth: string; history: Point[];
  wiseSource?: string | null; wisePayments?: RupeePayment[] | null; canFix?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!latest) {
    return (
      <div className="card text-sm text-slate-500">
        <div className="text-slate-700 dark:text-slate-300">Today's £ to ₹ rate</div>
        Not fetched yet. It is collected once a day from the European Central Bank.
      </div>
    );
  }
  const check = wise ? rateCheck(wise, latest.inrPerGbp) : null;
  const cmp = wise && !check?.wrong ? compareWithWise(latest.inrPerGbp, wise) : null;
  const rows = wisePayments ? paymentRates(wisePayments, latest.inrPerGbp) : null;
  const sentInr = rows?.reduce((t, r) => t + r.amount, 0) ?? 0, sentGbp = rows?.reduce((t, r) => t + r.amount_gbp, 0) ?? 0;
  const where = wiseSource === 'manual' ? 'set by hand on Admin'
    : rows?.length ? `from ${rows.length} rupee payment${rows.length === 1 ? '' : 's'}: ${inr(sentInr)} sent for ${gbp(sentGbp)}` : 'from this month\'s rupee payments';
  return (
    <div className="card">
      <button type="button" onClick={() => setOpen(!open)} className="w-full text-left" aria-expanded={open}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-sm text-slate-500">Today's £ to ₹ rate · {label}</div>
            <div className="text-2xl font-semibold tabular-nums">{rateLine(latest)}</div>
          </div>
          <div className="text-right text-sm">
            {/* DSH-13: the Wise logo beside the Wise rate */}
            <div className="flex items-center justify-end gap-1.5 text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#9FE870] px-1.5 py-0.5">
                <img src="/logos/wise.svg" alt="Wise" className="h-3.5 w-3.5" />
                <span className="text-xs font-bold text-[#163300]">Wise</span>
              </span>
              <span>{wiseMonth} Wise rate</span>
            </div>
            <div className={`text-lg font-semibold tabular-nums ${check?.wrong ? 'text-red-600 dark:text-red-400' : ''}`}>{wise ? `£1 = ₹${wise.toFixed(2)}` : 'No rupee payment yet this month'}</div>
            {wise && <div className="text-xs text-slate-500">{where}</div>}
          </div>
        </div>
        <div className="mt-1 text-xs text-slate-500">
          {cmp && <span className="mr-2 text-slate-700 dark:text-slate-300">{cmp.text}</span>}
          Source: European Central Bank{updated && ` · updated ${updated}`} · {open ? 'hide' : 'show'} last 30 days
        </div>
      </button>
      {/* FX-03 AC2: a Wise rate this far from the ECB rate is a typing mistake: say so and show which payment */}
      {check?.wrong && (
        <div className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
          <p className="font-medium">The {wiseMonth} Wise rate (£1 = ₹{wise!.toFixed(2)}) doesn&apos;t look right: it is {check.text} today&apos;s ECB rate of ₹{latest.inrPerGbp.toFixed(2)}.</p>
          {wiseSource === 'manual'
            ? <p className="mt-1">It was set by hand by the super admin on Admin (monthly ₹/£ rates). Clear it there to use the month&apos;s payments again.</p>
            : rows && rows.length > 0 ? (
              <>
                <p className="mt-1">It is the ₹ sent ÷ the £ that left the account, over these payments. The one marked has a £ figure (or ₹ amount) that doesn&apos;t fit: correct it and the rate is worked out again.</p>
                <ul className="mt-2 space-y-1">
                  {rows.map((p) => (
                    <li key={p.id} className={`flex flex-wrap items-baseline gap-x-3 rounded px-2 py-1 ${p.odd ? 'bg-red-100 font-medium dark:bg-red-900/40' : ''}`}>
                      <span>{p.paid_on ? short(p.paid_on) : 'no date'}</span>
                      <span>{p.vendor ?? 'Supplier'}</span>
                      <span className="tabular-nums">{inr(p.amount)} for {gbp(p.amount_gbp)}</span>
                      <span className="tabular-nums">→ £1 = ₹{p.rate.toFixed(2)}{p.odd ? ' ✗' : ''}</span>
                      {p.reference && <span className="text-xs">{p.reference}</span>}
                      {canFix && p.odd && <Link href={`/reconciliation/payments/${p.id}`} className="ml-auto text-xs underline">Correct this payment</Link>}
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="mt-1">Ask an admin to check this month&apos;s rupee payments on Reconciliation.</p>}
        </div>
      )}
      {open && <RateChart points={history} />}
      <p className="mt-2 text-xs text-slate-500">Purchases invoiced from 25 Nov 2026 are converted at the daily rate of their invoice date.</p>
    </div>
  );
}

function RateChart({ points }: { points: Point[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  if (points.length < 2) return <p className="mt-3 text-sm text-slate-500">Not enough days yet for a chart.</p>;

  const H = 160, top = 10, bottom = 24, left = 48, right = 10;
  const vals = points.map((p) => p.inrPerGbp);
  const lo = Math.floor(Math.min(...vals) * 2) / 2, hi = Math.ceil(Math.max(...vals) * 2) / 2 || lo + 1;
  const x = (i: number) => left + (i / (points.length - 1)) * (width - left - right);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo || 1)) * (H - top - bottom);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.inrPerGbp)}`).join(' ');
  const a = active != null ? points[active] : null;

  return (
    <div ref={box} className="relative mt-3" onMouseLeave={() => setActive(null)}>
      <svg width={width} height={H} role="img" aria-label="£ to ₹ rate, last 30 days">
        {[lo, (lo + hi) / 2, hi].map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--chart-text)">₹{t.toFixed(1)}</text>
          </g>
        ))}
        <path d={path} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.date}>
            <circle cx={x(i)} cy={y(p.inrPerGbp)} r={active === i ? 5 : 3} fill="var(--series-1)" stroke="var(--chart-surface, #fff)" strokeWidth={2} />
            <rect x={x(i) - 10} y={top} width={20} height={H - top - bottom} fill="transparent" tabIndex={0}
              aria-label={`${short(p.date)}: £1 = ₹${p.inrPerGbp.toFixed(2)}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} />
          </g>
        ))}
        <text x={left} y={H - 6} fontSize={11} fill="var(--chart-text)">{short(points[0].date)}</text>
        <text x={width - right} y={H - 6} fontSize={11} textAnchor="end" fill="var(--chart-text)">{short(points[points.length - 1].date)}</text>
      </svg>
      {a && active != null && (
        <div className="pointer-events-none absolute rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm shadow-md dark:border-slate-700 dark:bg-slate-900"
          style={{ left: Math.min(Math.max(x(active) - 60, 0), width - 120), top: Math.max(y(a.inrPerGbp) - 50, 0), width: 120 }}>
          <div className="text-xs text-slate-500">{short(a.date)}</div>
          <div className="font-semibold tabular-nums">₹{a.inrPerGbp.toFixed(2)}</div>
        </div>
      )}
    </div>
  );
}
