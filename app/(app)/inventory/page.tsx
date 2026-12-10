import Link from 'next/link';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { filterInventory, reorderAction, sortForRecount, statusOf, stockText, type InventoryRow } from '@/lib/inventory';
import { countStatus } from './data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Inventory' };

const TONE = { green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', red: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', grey: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' } as const;

/** INV-01: stock at 2 Copperfield Crescent for every product in the catalogue. */
export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  const supabase = await createClient();
  const [{ schedule }, { data, error }] = await Promise.all([countStatus(), supabase.from('v_inventory').select('*').order('cae_code').limit(10000)]);
  const all = (data ?? []) as (InventoryRow & { product_id: number; counted_by_name: string | null; in_last_count: boolean; on_order_date: string | null })[];
  // INV-12: Reorder (urgent) first; then INV-11: never counted, then counted longest ago, so it gets recounted
  const rows = sortForRecount(filterInventory(all, { q: sp.q, status: sp.status }));
  const counts = { reorder: all.filter((r) => statusOf(r).key === 'reorder').length, not_counted: all.filter((r) => r.counted == null).length };
  const banner = schedule.state === 'overdue' ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200'
    : schedule.state === 'due_today' ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300';

  return (
    <div className="space-y-4">
      {sp.counted && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Count saved: {sp.counted} product{sp.counted === '1' ? '' : 's'}.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-2xl font-semibold">Inventory</h1><p className="text-sm text-slate-500">Stock held at home, 2 Copperfield Crescent. Amazon warehouse stock is in Seller Central.</p></div>
        <div className="flex flex-wrap gap-2">
          {/* INV-10: reorder levels are set on their own page, so this list just shows stock */}
          {isAdmin(me) && <Link href="/inventory/levels" className="btn-ghost border border-slate-300 dark:border-slate-700">Set reorder levels</Link>}
          <Link href="/inventory/reorder" className="btn-ghost border border-slate-300 dark:border-slate-700">Reorder list{counts.reorder ? ` (${counts.reorder})` : ''}</Link>
          {me.role !== 'viewer' && <Link href="/inventory/count" className="btn">New count</Link>}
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
      <p className="text-sm text-slate-500">{rows.length} product{rows.length === 1 ? '' : 's'} · Reorder first, then not counted, then oldest count{counts.not_counted ? ` · ${counts.not_counted} not counted yet` : ''}</p>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Product</th><th className="num">Stock</th><th>Last count</th><th className="num">Reorder level</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const st = statusOf(r);
              return (
                <tr key={r.product_id}>
                  {/* INV-09: the CAE ID beside each product */}
                  <td className="whitespace-nowrap tabular-nums text-xs text-slate-500">{r.cae_code ?? '—'}</td>
                  <td><Link href={`/inventory/${r.product_id}`} className="font-medium hover:underline">{r.name}</Link>{r.parent_name && <div className="text-xs text-slate-500">{r.parent_name}</div>}</td>
                  <td className="num">{stockText(r)}</td>
                  <td className="whitespace-nowrap text-xs">{r.counted_on ? <>{dateLabel(r.counted_on)} · {r.counted_by_name ?? '—'}{!r.in_last_count && <div className="text-slate-500">Not in this count</div>}</> : '—'}</td>
                  <td className="num">{r.reorder_level ?? <span className="text-slate-400">—</span>}</td>
                  <td><span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${TONE[st.tone]}`}>{st.label}</span></td>
                  {/* INV-08: who to contact to reorder, or who ordered it */}
                  <td>{(() => { const a = reorderAction(r); return a.text ? <span className={`text-xs ${a.tone === 'red' ? 'font-medium text-red-600 dark:text-red-400' : a.tone === 'amber' ? 'text-amber-600' : 'text-slate-500'}`}>{a.text}</span> : null; })()}</td>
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
