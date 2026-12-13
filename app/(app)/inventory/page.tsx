import Link from 'next/link';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { countAge, countTime, filterInventory, inventorySummary, reorderAction, reorderAtText, sortForRecount, statusOf, stockParts, type InventoryRow } from '@/lib/inventory';
import { countStatus } from './data';
import { CaeCode } from '@/components/CaeCode';
import { isVariantCode, VARIANT_ROW } from '@/lib/variants';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Inventory' };

const TONE = { green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', grey: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' } as const;
const AGE = { green: 'text-emerald-700 dark:text-emerald-400', amber: 'text-amber-700 dark:text-amber-400', red: 'text-red-600 dark:text-red-400' } as const;

type Row = InventoryRow & { product_id: number; counted_at: string | null; counted_by_name: string | null; in_last_count: boolean; on_order_date: string | null };

/** INV-01, INV-13: stock at 2 Copperfield Crescent for every product in the catalogue, made easy to read: tiles at the top,
 *  one clear stock figure per product, the last count (when and by whom) and the reorder level. */
export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const supabase = await createClient();
  const [{ schedule, today }, { data, error }] = await Promise.all([countStatus(), supabase.from('v_inventory').select('*').order('cae_code').limit(10000)]);
  const all = (data ?? []) as Row[];
  // INV-12: Reorder (urgent) first; then INV-11: never counted, then counted longest ago, so it gets recounted
  const rows = sortForRecount(filterInventory(all, { q: sp.q, status: sp.status }));
  const sum = inventorySummary(all);
  const banner = schedule.state === 'overdue' ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
    : schedule.state === 'due_today' ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300';
  const lastAge = countAge(sum.last?.on ?? null, today);
  const tile = 'card block p-4 transition hover:ring-2 hover:ring-indigo-300';
  const active = (k: string) => (sp.status ?? '') === k ? 'ring-2 ring-indigo-500' : '';

  return (
    <div className="space-y-4">
      {sp.counted && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Count saved: {sp.counted} product{sp.counted === '1' ? '' : 's'}.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-2xl font-semibold">Inventory</h1><p className="text-sm text-slate-500">Stock held at home, 2 Copperfield Crescent. Amazon warehouse stock is in Seller Central.</p></div>
        <div className="flex flex-wrap gap-2">
          {/* INV-10: reorder levels are set on their own page, so this list just shows stock */}
          {isAdmin(me) && <Link href="/inventory/levels" className="btn-ghost border border-slate-300 dark:border-slate-700">Set reorder levels</Link>}
          <Link href="/inventory/reorder" className="btn-ghost border border-slate-300 dark:border-slate-700">Reorder list{sum.reorder ? ` (${sum.reorder})` : ''}</Link>
          {me.role !== 'viewer' && <Link href="/inventory/count" className="btn">New count</Link>}
        </div>
      </div>

      {/* INV-13 AC1/AC2: the whole picture at a glance; each tile opens that list */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Link href="/inventory" className={`${tile} ${active('')}`}>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Units in stock</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{sum.units.toLocaleString('en-GB')}</div>
          <div className="text-xs text-slate-500">across {sum.products} product{sum.products === 1 ? '' : 's'}</div>
        </Link>
        <Link href="/inventory?status=reorder" className={`${tile} ${active('reorder')} ${sum.reorder ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40' : ''}`}>
          <div className="text-xs font-medium uppercase tracking-wide text-red-700 dark:text-red-400">Reorder now</div>
          <div className={`mt-1 text-3xl font-semibold tabular-nums ${sum.reorder ? 'text-red-700 dark:text-red-400' : ''}`}>{sum.reorder}</div>
          <div className="text-xs text-slate-500">at or below the reorder level</div>
        </Link>
        <Link href="/inventory?status=on_order" className={`${tile} ${active('on_order')}`}>
          <div className="text-xs font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">On order</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{sum.onOrder}</div>
          <div className="text-xs text-slate-500">ordered, not arrived yet</div>
        </Link>
        <Link href="/inventory?status=not_counted" className={`${tile} ${active('not_counted')}`}>
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Not counted</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{sum.notCounted}</div>
          <div className="text-xs text-slate-500">never counted yet</div>
        </Link>
        <div className="card col-span-2 p-4 lg:col-span-1">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Last count</div>
          {sum.last ? (
            <>
              <div className="mt-1 text-lg font-semibold">{dateLabel(sum.last.on)}{countTime(sum.last.at) ? `, ${countTime(sum.last.at)}` : ''}</div>
              <div className="text-sm">by {sum.last.by ?? '—'} · <span className={AGE[lastAge.tone]}>{lastAge.label}</span></div>
            </>
          ) : <div className="mt-1 text-lg font-semibold text-red-600">No count yet</div>}
        </div>
      </div>
      <div className={`rounded-lg border p-3 text-sm font-medium ${banner}`}>{schedule.label}</div>

      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search product, parent or CAE ID…" className="input max-w-sm" />
        <select name="status" defaultValue={sp.status ?? ''} className="input w-44">
          <option value="">Any status</option><option value="ok">OK</option><option value="reorder">Reorder</option><option value="on_order">On order</option><option value="not_counted">Not counted</option>
        </select>
        <button className="btn">Show</button>
      </form>
      {error && <p className="text-red-600">{error.message}</p>}
      {/* INV-13 AC5: what the figures mean */}
      <p className="text-sm text-slate-500">
        <strong className="text-slate-700 dark:text-slate-200">Stock now</strong> = units at home now: the last count, plus any home boxes received since.{' '}
        <strong className="text-slate-700 dark:text-slate-200">Reorder at</strong> = order more when stock falls to this.{' '}
        {rows.length} product{rows.length === 1 ? '' : 's'} shown · reorder first, then not counted, then counted longest ago.
      </p>

      {/* phones: one card per product */}
      <div className="space-y-2 md:hidden">
        {rows.map((r) => <PhoneCard key={r.product_id} r={r} today={today} />)}
        {!rows.length && <p className="card py-6 text-center text-slate-500">No products match.</p>}
      </div>

      <div className="card hidden overflow-x-auto md:block">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Product</th><th className="num">Stock now</th><th>Last counted</th><th>Reorder at</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const st = statusOf(r), sp2 = stockParts(r), age = countAge(r.counted_on, today), a = reorderAction(r);
              return (
                <tr key={r.product_id} className={st.key === 'reorder' ? 'bg-red-50 dark:bg-red-950/30' : isVariantCode(r.cae_code) ? VARIANT_ROW : ''}>
                  {/* INV-09: the CAE ID beside each product */}
                  <td className="whitespace-nowrap"><CaeCode code={r.cae_code} /></td>
                  <td><Link href={`/inventory/${r.product_id}`} className="font-medium hover:underline">{r.name}</Link>{r.parent_name && <div className="text-xs text-slate-500">{r.parent_name}</div>}</td>
                  {/* INV-13 AC3: one clear number, how it is made up underneath */}
                  <td className="num">
                    {sp2.main == null ? <span className="text-sm text-slate-400">—</span> : <span className={`text-xl font-semibold tabular-nums ${st.key === 'reorder' ? 'text-red-700 dark:text-red-400' : ''}`}>{sp2.main}</span>}
                    {sp2.detail && <div className="whitespace-nowrap text-xs text-slate-500">{sp2.detail}</div>}
                  </td>
                  {/* INV-13 AC2: date, time, who, how long ago */}
                  <td className="whitespace-nowrap text-sm">
                    {r.counted_on ? <>
                      <div>{dateLabel(r.counted_on)}{countTime(r.counted_at) ? `, ${countTime(r.counted_at)}` : ''}</div>
                      <div className="text-xs text-slate-500">by {r.counted_by_name ?? '—'} · <span className={AGE[age.tone]}>{age.label}</span></div>
                      {!r.in_last_count && <div className="text-xs text-slate-500">Not in the latest count</div>}
                    </> : <span className={`text-xs ${AGE.red}`}>Never counted</span>}
                  </td>
                  {/* INV-13 AC4 */}
                  <td className={`whitespace-nowrap text-sm ${r.reorder_level == null ? 'text-slate-400' : ''}`}>{reorderAtText(r)}</td>
                  <td><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONE[st.tone]}`}>{st.label}</span></td>
                  {/* INV-08: who to contact to reorder, or who ordered it */}
                  <td>{a.text ? <span className={`text-xs ${a.tone === 'red' ? 'font-medium text-red-600 dark:text-red-400' : a.tone === 'amber' ? 'text-amber-600' : 'text-slate-500'}`}>{a.text}</span> : null}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-slate-500">No products match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** INV-13: the same figures as a card, for phones. */
function PhoneCard({ r, today }: { r: Row; today: string }) {
  const st = statusOf(r), sp = stockParts(r), age = countAge(r.counted_on, today), a = reorderAction(r);
  return (
    <Link href={`/inventory/${r.product_id}`} className={`card block p-3 ${st.key === 'reorder' ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">{r.name}</div>
          <div className="text-xs text-slate-500"><CaeCode code={r.cae_code} />{r.parent_name ? ` · ${r.parent_name}` : ''}</div>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${TONE[st.tone]}`}>{st.label}</span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div>
          <div className="text-xs text-slate-500">Stock now</div>
          <div className={`text-2xl font-semibold tabular-nums ${st.key === 'reorder' ? 'text-red-700 dark:text-red-400' : ''}`}>{sp.main ?? '—'}</div>
          {sp.detail && <div className="text-xs text-slate-500">{sp.detail}</div>}
        </div>
        <div className="text-right text-xs">
          <div className={r.reorder_level == null ? 'text-slate-400' : ''}>{reorderAtText(r)}</div>
          <div className="text-slate-500">{r.counted_on ? <>Counted {dateLabel(r.counted_on)}{countTime(r.counted_at) ? `, ${countTime(r.counted_at)}` : ''} by {r.counted_by_name ?? '—'}</> : null}</div>
          <div className={AGE[age.tone]}>{age.label}</div>
        </div>
      </div>
      {a.text && <div className={`mt-1 text-xs ${a.tone === 'red' ? 'font-medium text-red-600' : 'text-slate-500'}`}>{a.text}</div>}
    </Link>
  );
}
