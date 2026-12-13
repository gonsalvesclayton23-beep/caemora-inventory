import Link from 'next/link';
import { getProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel } from '@/lib/format';
import { reorderText, statusOf, reorderAction } from '@/lib/inventory';
import { UK_TZ } from '@/lib/tz';
import { OrderedForm } from '../forms';
import { CaeCode } from '@/components/CaeCode';
import { isVariantCode, VARIANT_ROW } from '@/lib/variants';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reorder list' };

/** INV-05: everything at or below its reorder level, how much to order, last supplier and price; mark Ordered; Export. */
export default async function ReorderList() {
  const me = await getProfile();
  const supabase = await createClient();
  const { data } = await supabase.from('v_reorder_list').select('*').order('cae_code');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  return (
    <div className="space-y-4">
      <Link href="/inventory" className="text-sm text-slate-500 hover:underline">← Inventory</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Reorder list</h1>
        <a href="/inventory/reorder/export" className="btn-ghost border border-slate-300 dark:border-slate-700">Export CSV</a>
      </div>
      <p className="text-sm text-slate-500">Products at or below their reorder level. Each has a case for every admin and India team member; marking it Ordered closes it for everyone.</p>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Product</th><th className="num">Stock</th><th className="num">Reorder level</th><th>Order</th><th>Last count</th><th>Last supplier · price</th><th>Action</th><th>Ordered?</th></tr></thead>
          <tbody>
            {(data ?? []).map((r: any) => {
              const st = statusOf(r);
              return (
                <tr key={r.product_id} className={isVariantCode(r.cae_code) ? VARIANT_ROW : ''}>
                  <td className="whitespace-nowrap"><CaeCode code={r.cae_code} /></td>
                  <td><Link href={`/inventory/${r.product_id}`} className="font-medium hover:underline">{r.name}</Link></td>
                  <td className="num font-semibold text-red-600 dark:text-red-400">{r.stock}</td>
                  <td className="num">{r.reorder_level}</td>
                  <td className="whitespace-nowrap">{reorderText(r.reorder_qty)}</td>
                  <td className="whitespace-nowrap text-xs">{dateLabel(r.counted_on)}</td>
                  <td className="text-xs">{r.last_supplier ?? '—'}{r.last_price != null && <> · {r.last_price_currency === 'GBP' ? '£' : '₹'}{Number(r.last_price).toFixed(2)}</>}</td>
                  <td>{(() => { const a = reorderAction(r); return a.text ? <span className={`text-xs ${a.tone === 'red' ? 'font-medium text-red-600 dark:text-red-400' : a.tone === 'amber' ? 'text-amber-600' : 'text-slate-500'}`}>{a.text}</span> : null; })()}</td>
                  <td>{st.key === 'on_order' ? <span className="text-xs text-amber-700 dark:text-amber-400">On order</span>
                    : me.role !== 'viewer' ? <OrderedForm product={r.product_id} today={today} /> : <span className="text-xs text-red-600">Reorder</span>}</td>
                </tr>
              );
            })}
            {!data?.length && <tr><td colSpan={9} className="py-6 text-center text-slate-500">Nothing needs reordering.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
