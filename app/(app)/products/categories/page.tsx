import Link from 'next/link';
import { getProfile, isSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AddCategoryForm, CategoryRow } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Product categories' };

/** PRD-23: the product categories. Everyone sees the list and how many products each has; only the super admin changes it. */
export default async function CategoriesPage() {
  const me = await getProfile();
  const supabase = await createClient();
  const [{ data: cats }, { data: used }] = await Promise.all([
    supabase.from('product_categories').select('id, label, active, sort_order').order('sort_order').order('label'),
    supabase.from('products').select('product_category_id').eq('active', true).is('variant_of', null).not('product_category_id', 'is', null).limit(20000),
  ]);
  const count = new Map<number, number>();
  for (const r of used ?? []) count.set(r.product_category_id, (count.get(r.product_category_id) ?? 0) + 1);
  const boss = isSuperAdmin(me);
  return (
    <div className="space-y-4">
      <div>
        <Link href="/products" className="text-sm text-slate-500 hover:underline">← Products catalogue</Link>
        <h1 className="text-2xl font-semibold">Product categories</h1>
        <p className="text-sm text-slate-500">Every product has one of these; a variant always has its parent&apos;s. {boss
          ? 'Add, rename or switch off a category here. A switched-off category stays on the products that have it but is not offered for new ones.'
          : 'Only the super admin can add, rename or switch off a category.'}</p>
      </div>
      {boss && <AddCategoryForm />}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Category</th><th className="num">Products</th>{boss && <th />}</tr></thead>
          <tbody>
            {(cats ?? []).map((c: any) => <CategoryRow key={c.id} c={c} products={count.get(c.id) ?? 0} edit={boss} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
