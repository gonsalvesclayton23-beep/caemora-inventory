import Link from 'next/link';
import { WORLD } from '@/lib/worldMap';
import type { SupplierRegion } from '@/lib/suppliers';

const TONE: Record<string, string> = { IN: '#f97316', CN: '#ef4444', GB: '#3b82f6' };

/**
 * SUP-15 AC2/AC3: where the suppliers are: a world map with India, China and the UK coloured, each pinned with its number of
 * suppliers, and a card per country underneath. Choosing a country (on the map or its card) shows only its suppliers.
 */
export function SupplierMap({ regions, chosen, href }: { regions: SupplierRegion[]; chosen?: string; href: (country: string | null) => string }) {
  const max = Math.max(1, ...regions.map((r) => r.count));
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Where our suppliers are</h2>
        {chosen != null && <Link href={href(null)} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">Show every country</Link>}
      </div>
      <svg viewBox={`0 0 ${WORLD.width} ${WORLD.height}`} className="block h-auto w-full rounded-lg bg-sky-50 dark:bg-slate-900" role="img"
        aria-label={`World map: ${regions.filter((r) => r.key).map((r) => `${r.label} ${r.count}`).join(', ')}`}>
        <path d={WORLD.land} className="fill-slate-200 stroke-white dark:fill-slate-700 dark:stroke-slate-900" strokeWidth={0.6} />
        {(Object.entries(WORLD.countries) as [string, { d: string; x: number; y: number }][]).map(([k, c]) => {
          const r = regions.find((x) => x.key === k);
          const on = chosen == null || chosen === k;
          return (
            <Link key={k} href={href(k)} aria-label={`${r?.label ?? k}: ${r?.count ?? 0} suppliers`}>
              <path d={c.d} fill={TONE[k]} opacity={on ? 0.85 : 0.3} stroke="white" strokeWidth={0.8} />
              <circle cx={c.x} cy={c.y} r={10 + 8 * ((r?.count ?? 0) / max)} fill="white" stroke={TONE[k]} strokeWidth={3} opacity={on ? 1 : 0.5} />
              <text x={c.x} y={c.y} dy="0.35em" textAnchor="middle" fontSize={14} fontWeight={700} fill="#0f172a">{r?.count ?? 0}</text>
            </Link>
          );
        })}
      </svg>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {regions.map((r) => (
          <li key={r.key || 'none'}>
            <Link href={href(r.key || 'none')}
              className={`block rounded-lg border-2 p-3 hover:bg-slate-50 dark:hover:bg-slate-900 ${chosen === (r.key || 'none') ? 'border-indigo-500' : 'border-slate-200 dark:border-slate-800'}`}
              style={TONE[r.key] ? { borderLeftColor: TONE[r.key], borderLeftWidth: 6 } : undefined}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium"><span aria-hidden>{r.flag}</span> {r.label}</span>
                <span className="text-2xl font-semibold tabular-nums">{r.count}</span>
              </div>
              <div className="text-xs text-slate-500">{r.count === 1 ? '1 supplier' : `${r.count} suppliers`} · {r.lines} purchase line{r.lines === 1 ? '' : 's'}</div>
              {r.kinds.length > 0 && <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">{r.kinds.map(([k, n]) => `${n} ${k}`).join(' · ')}</div>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
