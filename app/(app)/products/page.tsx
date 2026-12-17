import Link from 'next/link';
import { getProfile, isAdmin, isStaff, isSuperAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { CatalogueSearch } from './CatalogueSearch';
import { CatalogueTable } from './CatalogueTable';
import { CompanySelect } from '@/components/CompanySelect';
import { NewProductForm } from './NewProductForm';
import { PriceChanges } from './PriceChanges';
import { catalogueTree } from '@/lib/variants';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Products catalogue' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; company?: string; category?: string }> }) {
  const { q, company, category } = await searchParams;
  const categoryId = Number(category) || null;
  const me = await getProfile();
  const supabase = await createClient();
  const cols = 'id, cae_code, parent_name, name, category, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, agreed_courier_from, notes, variant_of, variant_label, variant_seq, product_category_id';
  let query = supabase.from('products')
    .select(`${cols}${company ? ', listings!inner(company_code)' : ''}`)
    .eq('active', true).order('cae_code').limit(400);   // PRD-20: listings and other SKUs are on each product's page, not here
  if (categoryId) query = query.eq('product_category_id', categoryId);   // PRD-23: a variant has its parent's category
  // PRD-10: search by name or CAE ID (PRD-14: or parent name)
  if (q) { const s = q.replace(/[%,()]/g, ' ').trim(); query = query.or(`name.ilike.%${s}%,parent_name.ilike.%${s}%,cae_code.ilike.%${s}%`); }
  if (company) query = query.eq('listings.company_code', company.toUpperCase());
  const { data: found, error } = await query;
  // PRD-26: a matching variant is shown under its parent, and a matching parent with its variants
  const searching = Boolean(q || company || categoryId);
  let products = (found ?? []) as any[];
  if (searching && products.length) {
    const have = new Set(products.map((p) => p.id));
    const parents = [...new Set(products.map((p) => p.variant_of ?? p.id))];
    const { data: more } = await supabase.from('products').select(cols).eq('active', true)
      .or(`id.in.(${parents.join(',')}),variant_of.in.(${parents.join(',')})`).limit(1000);
    products = [...products, ...((more ?? []) as any[]).filter((p) => !have.has(p.id))].sort((a, b) => (a.cae_code < b.cae_code ? -1 : 1));
  }
  const [{ companies }, { data: changes }, { data: cats }] = await Promise.all([
    referenceData(),
    // PRD-12: agreed rate changes waiting for the super admin
    supabase.from('v_price_change_requests').select('id, kind, entity_id, label, summary, reason, requested_by, requested_by_name, requested_at')
      .eq('status', 'pending').eq('kind', 'rate_card').order('requested_at'),
    supabase.from('product_categories').select('id, label, active, sort_order').order('sort_order'),
  ]);
  const catLabel = new Map<number, string>(((cats ?? []) as any[]).map((c) => [c.id, c.label]));

  // last purchase of each product, for a quick price check
  const ids = products.map((p: any) => p.id);
  const { data: recent } = ids.length
    ? await supabase.from('purchase_lines').select('product_id, unit_price, courier_per_unit, currency, period_month')
        .in('product_id', ids).order('period_month', { ascending: false }).order('id', { ascending: false }).limit(2000)
    : { data: [] };
  const last = new Map<number, any>();
  for (const r of recent ?? []) if (!last.has(r.product_id)) last.set(r.product_id, r);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h1 className="text-2xl font-semibold">Products catalogue</h1>
        {/* PRD-11 AC2: admins and the India team add products here */}
        {isStaff(me) && <NewProductForm companies={companies} />}
      </div>
      <PriceChanges changes={changes ?? []} superAdmin={isSuperAdmin(me)} me={me.id} admin={isAdmin(me)} />
      <form className="flex flex-wrap gap-2" action="/products">
        {/* PRD-15: products already in the catalogue are listed from the first letter typed */}
        <CatalogueSearch key={q ?? ''} q={q} company={company} category={category} />
        {/* PRD-23 AC4: by category */}
        <select name="category" defaultValue={category ?? ''} className="input w-56" aria-label="Category">
          <option value="">All categories</option>
          {((cats ?? []) as any[]).map((c) => <option key={c.id} value={c.id}>{c.label}{c.active ? '' : ' (switched off)'}</option>)}
        </select>
        {/* UI-08: companies are chosen from a list, never typed */}
        <CompanySelect companies={companies} name="company" defaultValue={company?.toUpperCase() ?? ''} all="All companies" className="w-48" />
        <button className="btn">Show</button>
        {searching && <Link href="/products" className="btn-ghost">Clear</Link>}
        <Link href="/products/categories" className="btn-ghost">Categories</Link>
      </form>
      <p className="text-sm text-slate-500">Each product&apos;s agreed product cost and courier per unit are checked on every purchase: a higher price or courier is flagged. {/* PRD-29 */}Once entered they are locked 🔒: {isSuperAdmin(me) ? 'you change them in the right-hand column.' : isStaff(me) ? 'only the super admin changes them; use Request a change, with a reason, and it waits for approval.' : 'only the super admin changes them.'}</p>
      {error && <p className="text-red-600">{error.message}</p>}
      {/* PRD-26: parents with their variants folded under them */}
      <CatalogueTable key={`${q ?? ''}|${company ?? ''}|${category ?? ''}`} openAll={searching}
        rights={{ admin: isAdmin(me), superAdmin: isSuperAdmin(me), staff: isStaff(me), waiting: ((changes ?? []) as any[]).map((c) => c.entity_id) }}
        tree={catalogueTree(products.map((p: any) => ({ ...p, category_label: catLabel.get(p.product_category_id) ?? null, last: last.get(p.id) ?? null })))} />
    </div>
  );
}
