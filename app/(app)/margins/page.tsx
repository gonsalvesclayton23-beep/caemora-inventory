import { Fragment } from 'react';
import Link from 'next/link';
import { getProfile, isAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { compareProduct, findMatches, fxLabel, gbp, pct, PLATFORMS, sortLines, type Channel } from '@/lib/margin';
import { createClient } from '@/lib/supabase/server';
import { marginSettings, todaysRate } from './data';
import { fxDrop } from '@/lib/payments';
import { loadProducts } from './load';
import { withoutMarginLine } from '@/lib/catalogue';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Product margins' };

const SORTS: Record<string, string> = { name: 'Product', landed: 'Landed', best_roi: 'Best ROI', worst_roi: 'Lowest ROI',
  ...Object.fromEntries(PLATFORMS.map((p) => [`roi_${p.code}`, `${p.label} ROI`])) };
const tone = { red: 'text-red-600 dark:text-red-400', green: 'text-emerald-600 dark:text-emerald-400', grey: 'text-slate-400' } as const;

export default async function MarginsPage({ searchParams }: { searchParams: Promise<{ company?: string; platform?: string; sort?: string; dir?: string; q?: string }> }) {
  const sp = await searchParams;
  const company = sp.company?.toUpperCase() || '';
  const platform = (PLATFORMS.some((p) => p.code === sp.platform) ? sp.platform : '') as Channel | '';
  const sort = sp.sort && sp.sort in SORTS ? sp.sort : 'name';
  const dir = sp.dir === 'desc' ? 'desc' : 'asc';
  const me = await getProfile();
  const supabase = await createClient();
  const [{ companies }, { settings }, { products, error }, { data: dismissed }, fx, { data: alertPct }, { data: catalogue }] = await Promise.all([
    referenceData(), marginSettings(), loadProducts(), supabase.from('margin_match_dismissed').select('a_id, b_id'),
    todaysRate(), supabase.from('settings').select('value').eq('key', 'fx_drop_alert_pct').maybeSingle(),
    // MRG-29: the catalogue's products, so those with no margin line yet are listed too (a new product shows at once)
    supabase.from('products').select('id, cae_code, name, parent_name').eq('active', true).order('cae_code').limit(5000),
  ]);
  // FX-02 AC1: products whose margin was worked out at a rate well above today's: landed cost and lowest profit, then and now
  const dropPct = Number(alertPct?.value ?? 2);
  const lowestProfit = (c: ReturnType<typeof compareProduct>) => {
    const ps = c.rows.filter((r) => r.state === 'priced').map((r) => r.result!.profit);
    return ps.length ? Math.min(...ps) : null;
  };
  const dropped = fx.rate == null ? [] : fxDrop(products.filter((p) => p.costs.productCostCurrency === 'INR' || p.costs.courierCurrency === 'INR').map((p) => {
    const then = compareProduct(p.costs, p.entries, settings), now = compareProduct({ ...p.costs, fxRate: fx.rate! }, p.entries, settings);
    return { id: p.id, name: p.name, fxRate: Number(p.costs.fxRate), landedThen: then.landed, landedNow: now.landed, profitThen: lowestProfit(then), profitNow: lowestProfit(now) };
  }), fx.rate, dropPct);

  let rows = products.map((p) => {
    const c = compareProduct(p.costs, p.entries, settings);
    const priced = c.rows.filter((r) => r.state === 'priced' && (!company || r.companyCode === company));
    const rois = priced.map((r) => r.result!.roi).filter((x): x is number => x != null);
    const best_roi = rois.length ? Math.max(...rois) : null, worst_roi = rois.length ? Math.min(...rois) : null;
    const sortValue: string | number | null = sort === 'name' ? p.name : sort === 'landed' ? c.landed : sort === 'best_roi' ? best_roi : sort === 'worst_roi' ? worst_roi
      : c.rows.find((x) => `roi_${x.channel}` === sort)?.result?.roi ?? null;
    return { ...p, c, priced, landed: c.landed, best_roi, sortValue };
  });
  // company: products with a platform sold by that company; platform: products priced on it
  if (company) rows = rows.filter((r) => r.priced.length > 0 || r.entries.some((e) => e.companyCode === company));
  if (platform) rows = rows.filter((r) => r.c.rows.some((x) => x.channel === platform && x.state === 'priced'));
  if (sp.q) { const q = sp.q.toLowerCase(); rows = rows.filter((r) => [r.name, r.asin, r.fnsku, r.cae_code].some((x: string | null) => x?.toLowerCase().includes(q))); }
  rows = sortLines(rows, 'sortValue', dir);
  // MRG-29 AC1: catalogue products with no margin line yet (not when filtering by company or platform: they have no prices)
  let noLine = company || platform ? [] : withoutMarginLine((catalogue ?? []) as { id: number; cae_code: string | null; name: string; parent_name: string | null }[], products.map((p: any) => p.product_id));
  if (sp.q) { const q = sp.q.toLowerCase(); noLine = noLine.filter((p) => [p.name, p.cae_code, p.parent_name].some((x) => x?.toLowerCase().includes(q))); }
  const below = rows.reduce((n, r) => n + r.priced.filter((x) => x.status.tone === 'red').length, 0);

  const skip = new Set((dismissed ?? []).map((d: any) => `${d.a_id}-${d.b_id}`));
  const matches = findMatches(products.map((p) => ({ id: p.id, name: p.name, asin: p.asin, channels: p.entries.map((e) => e.channel) })))
    .filter((m) => !skip.has(`${m.a}-${m.b}`));

  const qs = (over: Record<string, string>) => `/margins?${new URLSearchParams({ ...(company && { company }), ...(platform && { platform }), ...(sp.q && { q: sp.q }), sort, dir, ...over })}`;
  const head = (k: string, label = SORTS[k], cls = '') => (
    <th className={cls}><Link href={qs({ sort: k, dir: sort === k && dir === 'asc' ? 'desc' : 'asc' })} className="hover:underline">{label}{sort === k ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}</Link></th>
  );
  const exportQs = new URLSearchParams({ ...(company && { company }), ...(platform && { platform }) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Product margins</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/margins/settings" className="btn-ghost border border-slate-300 dark:border-slate-700">Fees and ROI target</Link>
          <a href={`/margins/export?${exportQs}`} className="btn-ghost border border-slate-300 dark:border-slate-700">Export CSV</a>
          {/* MRG-26: check a new product's margin without adding it anywhere; MRG-27: coloured so it stands out */}
          <Link href="/margins/check" className="btn-accent">Check a margin</Link>
          {isAdmin(me) && <Link href="/margins/new" className="btn">New line</Link>}
        </div>
      </div>

      {dropped.length > 0 && (
        <details className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
          <summary className="cursor-pointer font-medium">
            The ₹/£ rate has dropped to {fx.rate!.toFixed(2)}: {dropped.length} product{dropped.length === 1 ? '' : 's'} were worked out at a rate more than {dropPct}% higher. Their landed cost goes up and profit down →
          </summary>
          <table className="table mt-2">
            <thead><tr><th>Product</th><th className="num">Rate used</th><th className="num">Down</th><th className="num">Landed then</th><th className="num">Landed now</th><th className="num">Lowest profit then</th><th className="num">Lowest profit now</th></tr></thead>
            <tbody>{dropped.map((d) => (
              <tr key={d.id}>
                <td><Link href={`/margins/${d.id}`} className="hover:underline">{d.name}</Link></td>
                <td className="num">{d.fxRate.toFixed(2)}</td><td className="num">−{d.dropPct}%</td>
                <td className="num">{gbp(d.landedThen)}</td><td className="num">{gbp(d.landedNow)}</td>
                <td className="num">{d.profitThen == null ? '—' : gbp(d.profitThen)}</td>
                <td className="num">{d.profitNow == null ? '—' : gbp(d.profitNow)}{d.profitChange != null && d.profitChange < 0 && <span className="ml-1 text-xs">({gbp(d.profitChange)})</span>}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-1 text-xs">Open a product and use &quot;Use today&apos;s rate&quot; once you accept the new rate. The warning level ({dropPct}%) is a setting.</p>
        </details>
      )}

      {isAdmin(me) && matches.length > 0 && (
        <Link href="/margins/matches" className="block rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          {matches.length} possible match{matches.length === 1 ? '' : 'es'}: lines that look like the same product on different platforms. Review and confirm each one →
        </Link>
      )}

      <form className="flex flex-wrap gap-2">
        <select name="company" defaultValue={company} className="input w-52">
          <option value="">All companies</option>
          {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        <select name="platform" defaultValue={platform} className="input w-44">
          <option value="">All platforms</option>
          {PLATFORMS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
        </select>
        <input name="q" defaultValue={sp.q} placeholder="Product, CAE ID, ASIN or FNSKU" className="input max-w-xs" />
        <button className="btn">Show</button>
      </form>

      <p className="text-sm text-slate-500">
        {rows.length} product{rows.length === 1 ? '' : 's'} with a margin line{noLine.length ? <> · {noLine.length} in the catalogue with no margin line yet (at the bottom)</> : null} · ROI target {settings.roiTargetPct}%{below ? <> · <span className="text-red-600 dark:text-red-400">{below} platform price{below === 1 ? '' : 's'} below target</span></> : null}.
        {' '}One line per product; each platform cell shows the price, the profit per unit in £ and the ROI. ★ = best return. They do not change purchases, shipments or payments.
      </p>
      {error && <p className="text-red-600">{error.message}</p>}

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            {/* MRG-14: Amazon FBA and FBM sit together under one "Amazon" heading */}
            <tr>
              <th colSpan={2} className="!border-b-0"></th>
              {[...new Set(PLATFORMS.map((p) => p.group))].map((g) => {
                const n = PLATFORMS.filter((p) => p.group === g).length;
                return <th key={g} colSpan={n} className={`!border-b-0 text-center ${n > 1 ? 'font-semibold text-slate-700 dark:text-slate-200' : ''}`}>{n > 1 ? g : ''}</th>;
              })}
              <th className="!border-b-0"></th>
            </tr>
            <tr>
            {head('name')}{head('landed', 'Landed', 'num')}
            {PLATFORMS.map((p) => <Fragment key={p.code}>{head(`roi_${p.code}`, PLATFORMS.filter((x) => x.group === p.group).length > 1 ? p.label.replace(`${p.group} `, '') : p.label, 'num')}</Fragment>)}
            {head('best_roi', 'Best ROI', 'num')}
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <span className="mr-1.5 text-xs font-semibold tabular-nums text-slate-500">{r.cae_code}</span><Link href={`/margins/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                  <div className="text-xs text-slate-500">{[r.asin, r.fnsku, r.owner].filter(Boolean).join(' · ')}</div>
                  <div className="text-xs text-slate-400">₹{Number(r.fx_rate).toFixed(2)}/£ · {fxLabel(r.fx_source, r.fx_rate_date)}</div>
                </td>
                <td className="num">{gbp(r.landed)}</td>
                {PLATFORMS.map((p) => {
                  const x = r.c.rows.find((y) => y.channel === p.code);
                  if (!x) return <td key={p.code} className="num text-xs text-slate-400">hidden</td>;
                  if (x.state !== 'priced') return <td key={p.code} className="num text-xs text-slate-400">Not priced</td>;
                  const dim = company && x.companyCode !== company;
                  return (
                    <td key={p.code} className={`num whitespace-nowrap ${x.status.tone === 'red' ? 'bg-red-50/60 dark:bg-red-950/20' : ''} ${dim ? 'opacity-50' : ''}`}>
                      <div>{gbp(x.price)}</div>
                      {/* MRG-24: the profit per unit in £ as well as the ROI */}
                      <div className={`font-medium ${x.result!.profit < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{x.result!.profit < 0 ? '−' : ''}{gbp(Math.abs(x.result!.profit))} profit</div>
                      <div className={`font-medium ${tone[x.status.tone]}`}>{x.best ? '★ ' : ''}{pct(x.result!.roi)} ROI</div>
                      <div className="text-xs text-slate-500">{x.companyCode}{x.feesNotSetUp ? ' · fees not set up' : ''}</div>
                    </td>
                  );
                })}
                <td className="num font-medium">{pct(r.best_roi)}</td>
              </tr>
            ))}
            {noLine.length > 0 && (
              <tr><td colSpan={PLATFORMS.length + 3} className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-900">In the catalogue, no margin line yet</td></tr>
            )}
            {noLine.map((p) => (
              <tr key={`p${p.id}`} className="text-slate-500">
                <td>
                  <span className="mr-1.5 text-xs font-semibold tabular-nums">{p.cae_code}</span><Link href={`/products/${p.id}`} className="hover:underline">{p.name}</Link>
                  {p.parent_name && <div className="text-xs">{p.parent_name}</div>}
                </td>
                <td colSpan={PLATFORMS.length + 2} className="text-sm">
                  No margin line yet.{' '}
                  {isAdmin(me) && <Link href={`/margins/new?product=${p.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">Add margin line</Link>}
                </td>
              </tr>
            ))}
            {!rows.length && !noLine.length && <tr><td colSpan={8} className="py-6 text-center text-slate-500">No lines yet.{isAdmin(me) ? ' Use “New line” to add one.' : ''}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
