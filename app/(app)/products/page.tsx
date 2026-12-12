import Link from 'next/link';
import { getProfile, isAdmin, isStaff, isSuperAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { money, monthLabel } from '@/lib/format';
import { CatalogueSearch } from './CatalogueSearch';
import { UnitCostForm } from './UnitCostForm';
import { NewProductForm } from './NewProductForm';
import { PriceChanges } from './PriceChanges';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Products catalogue' };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ q?: string; company?: string }> }) {
  const { q, company } = await searchParams;
  const me = await getProfile();
  const supabase = await createClient();
  let query = supabase.from('products')
    .select(`id, cae_code, parent_name, name, category, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, agreed_courier_from, notes, product_skus(platform, sku), ${company ? 'listings!inner' : 'listings'}(company_code, channel, fnsku, asin, sku)`)
    .eq('active', true).order('cae_code').limit(400);
  // PRD-10: search by name or CAE ID (PRD-14: or parent name)
  if (q) { const s = q.replace(/[%,()]/g, ' ').trim(); query = query.or(`name.ilike.%${s}%,parent_name.ilike.%${s}%,cae_code.ilike.%${s}%`); }
  if (company) query = query.eq('listings.company_code', company.toUpperCase());
  const { data: products, error } = await query;
  const [{ companies }, { data: changes }] = await Promise.all([
    referenceData(),
    // PRD-12: agreed rate changes waiting for the super admin
    supabase.from('v_price_change_requests').select('id, kind, entity_id, label, summary, requested_by, requested_by_name, requested_at')
      .eq('status', 'pending').eq('kind', 'rate_card').order('requested_at'),
  ]);

  // last purchase of each product, for a quick price check
  const ids = (products ?? []).map((p: any) => p.id);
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
        <CatalogueSearch key={q ?? ''} q={q} company={company} />
        <input name="company" defaultValue={company} placeholder="Company (e.g. ARC)" className="input w-40 uppercase" />
        <button className="btn">Show</button>
        {(q || company) && <Link href="/products" className="btn-ghost">Clear</Link>}
      </form>
      <p className="text-sm text-slate-500">Each product&apos;s agreed product cost and courier per unit are checked on every purchase: a higher price or courier is flagged. {isAdmin(me) ? (isSuperAdmin(me) ? 'Edit them in the right-hand column.' : 'Edit them in the right-hand column; a change waits for the super admin\'s approval.') : 'Only an admin can change them.'}</p>
      {error && <p className="text-red-600">{error.message}</p>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>CAE ID</th><th>Parent</th><th>Product</th><th>Listings</th><th>Last bought</th><th className="num">Agreed cost / unit</th></tr></thead>
          <tbody>
            {(products ?? []).map((p: any) => {
              const l = last.get(p.id);
              return (
                <tr key={p.id}>
                  <td className="whitespace-nowrap tabular-nums text-xs text-slate-500">{p.cae_code}</td>
                  <td className="text-sm text-slate-600">{p.parent_name ?? '—'}</td>
                  <td>
                    {/* PRD-19: opens the product's page, where it is edited */}
                    <Link href={`/products/${p.id}`} className="font-medium text-indigo-700 hover:underline dark:text-indigo-300">{p.name}</Link>
                    {p.category === 'consumable' && <span className="ml-2 text-xs text-slate-500">consumable</span>}
                    {p.notes && <div className="max-w-md truncate text-xs text-slate-400" title={p.notes}>{p.notes}</div>}
                  </td>
                  <td className="text-xs text-slate-500">
                    {p.listings.map((x: any) => <div key={`${x.company_code}${x.fnsku ?? x.asin ?? x.channel}`}>{x.company_code} · {x.channel}{x.fnsku ? ` · ${x.fnsku}` : ''}{x.asin ? ` · ${x.asin}` : ''}{x.sku ? ` · ${x.sku}` : ''}</div>)}
                    {(p.product_skus ?? []).map((x: any) => <div key={x.platform}>{x.platform} · {x.sku}</div>)}
                  </td>
                  <td className="whitespace-nowrap text-xs">{l ? <>{money(l.unit_price, l.currency)} + {money(l.courier_per_unit, l.currency)}<div className="text-slate-500">{monthLabel(l.period_month)}</div></> : '—'}</td>
                  <td className="num">
                    {isAdmin(me) ? <UnitCostForm p={p} /> : <div className="text-xs">
                      <div>Product {p.agreed_unit_price != null ? money(p.agreed_unit_price, p.agreed_price_currency) : '—'}</div>
                      <div>Courier {p.agreed_courier_per_unit != null ? money(p.agreed_courier_per_unit, p.agreed_courier_currency) : '—'}</div></div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
