import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { filterInventory, statusOf, stockText, type InventoryRow } from '@/lib/inventory';
import { ReorderCell } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Set reorder levels' };

/** INV-10: admins set every product's reorder level and order quantity on one page, away from the Inventory list. */
export default async function ReorderLevels({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/inventory');
  const supabase = await createClient();
  const { data } = await supabase.from('v_inventory').select('*').order('cae_code').limit(10000);
  const rows = filterInventory((data ?? []) as (InventoryRow & { product_id: number })[], { q: sp.q });
  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-slate-500 hover:underline">← Inventory</Link>
      <h1 className="text-2xl font-semibold">Set reorder levels</h1>
      <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <p><strong>Reorder level</strong>: when stock at home is at or below this number, the product turns red (Reorder), goes on the Reorder list and a case opens for everyone. Leave blank and it never does.</p>
        <p className="mt-1"><strong>Order quantity</strong>: how many to buy when it does. It is shown on the Reorder list, in the case and in the CSV for the supplier.</p>
        <p className="mt-1 text-slate-500">Example: level 20, order 100 means &ldquo;when 20 or fewer are left, order 100&rdquo;. Press Save on each row you change.</p>
      </div>
      <form className="flex gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search product, parent or CAE ID…" className="input max-w-sm" />
        <button className="btn">Show</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Product</th><th className="num">Stock</th><th>Status</th><th>Reorder level · Order quantity</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product_id}>
                <td className="whitespace-nowrap tabular-nums text-xs text-slate-500">{r.cae_code ?? '—'}</td>
                <td><span className="font-medium">{r.name}</span>{r.parent_name && <div className="text-xs text-slate-500">{r.parent_name}</div>}</td>
                <td className="num whitespace-nowrap">{stockText(r)}</td>
                <td className="whitespace-nowrap text-xs">{statusOf(r).label}</td>
                <td><ReorderCell product={r.product_id} level={r.reorder_level} qty={r.reorder_qty} /></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No products match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
