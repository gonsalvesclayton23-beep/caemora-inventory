'use client';
import { useEffect, useState } from 'react';
import { clockParts, INDIA_TZ, UK_TZ } from '@/lib/tz';
import { IndiaFlag, UkFlag } from './Flags';

/** DSH-03: live UK and India clocks, from the time zones rather than the device's clock. DSH-12: each with its flag. */
export function Clocks() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);

  const clocks = [
    { label: 'UK', tz: UK_TZ, Flag: UkFlag },
    { label: 'India', tz: INDIA_TZ, Flag: IndiaFlag },
  ];
  return (
    <div className="flex gap-2" aria-live="off">
      {clocks.map((c) => {
        const p = now ? clockParts(now, c.tz) : null;
        return (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1.5 text-xs text-slate-500"><c.Flag className={c.label === 'UK' ? 'h-5 w-10' : 'h-5 w-[1.875rem]'} /><span>{c.label}{p && <span className="ml-1">{p.zone}</span>}</span></div>
            <div className="text-xl font-semibold tabular-nums leading-tight">{p?.time ?? '--:--'}</div>
            <div className="text-xs text-slate-500">{p?.day ?? ' '}</div>
          </div>
        );
      })}
    </div>
  );
}
