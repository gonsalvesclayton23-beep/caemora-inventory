import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { referenceData } from '@/lib/data';
import { monthLabel } from '@/lib/format';
import { ProductForm } from '../ProductForm';
import { PickProduct } from './PickProduct';
import { marginSettings, productValues, todaysRate } from '../data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New product margin line' };

export default async function NewMarginProduct({ searchParams }: { searchParams: Promise<{ company?: string; product?: string }> }) {
  const sp = await searchParams;
  const me = await getProfile();
  if (!isAdmin(me)) redirect('/margins');
  const supabase = await createClient();
  const [{ companies }, { settings }, fx] = await Promise.all([referenceData(), marginSettings(), todaysRate()]);
  const companyCode = companies.some((c) => c.code === sp.company?.toUpperCase()) ? sp.company!.toUpperCase() : companies[0]?.code ?? 'CMR';

  // pick a product: fills the name, ASIN/FNSKU (that company's listing) and the latest purchase cost, which can be edited
  let product: any = null, last: any = null;
  if (sp.product) {
    const id = Number(sp.product);
    const [{ data: p }, { data: l }] = await Promise.all([
      supabase.from('products').select('id, name, cae_code, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, listings(company_code, asin, fnsku)').eq('id', id).maybeSingle(),
      supabase.from('purchase_lines').select('unit_price, courier_per_unit, currency, period_month')
        .eq('product_id', id).not('unit_price', 'is', null).order('period_month', { ascending: false }).order('id', { ascending: false }).limit(1),
    ]);
    product = p; last = l?.[0] ?? null;
  }
  const listing = product?.listings?.find((x: any) => x.company_code === companyCode) ?? product?.listings?.[0];
  const initial = productValues({
    id: undefined, product_id: product?.id ?? null, name: product?.name ?? '', asin: listing?.asin, fnsku: listing?.fnsku, owner: me.full_name, notes: null,
    // PRD-16: the product's agreed cost and courier first, else its latest purchase
    product_cost: product?.agreed_unit_price ?? last?.unit_price ?? null, product_cost_currency: product?.agreed_unit_price != null ? product.agreed_price_currency : last?.currency,
    courier_cost: product?.agreed_courier_per_unit ?? last?.courier_per_unit ?? null, courier_currency: product?.agreed_courier_per_unit != null ? product.agreed_courier_currency : last?.currency,
    fx_rate: fx.rate, fx_rate_date: fx.date, fx_source: fx.source,
  }, [], settings, companyCode);
  delete initial.id;
  const costNote = product?.agreed_unit_price != null ? 'The product\'s agreed cost and courier per unit (Products catalogue); you can change them here.'
    : last ? `From the latest purchase (${monthLabel(last.period_month)}); you can change it.` : product ? 'No agreed cost or purchase yet; enter the cost.' : null;

  return (
    <div className="space-y-4">
      <Link href="/margins" className="text-sm text-slate-500 hover:underline">← Product margins</Link>
      <h1 className="text-2xl font-semibold">New product margin line</h1>
      <p className="text-sm text-slate-500">Enter the product once, then a price for each platform it is sold on. Platforms with no price show “Not priced”.</p>
      {/* MRG-27: a new product's margin is checked first, so the way there stands out */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
        <p className="flex-1 text-sm text-amber-900 dark:text-amber-200"><strong>New product, not in the catalogue yet?</strong> Check its margin first. Nothing is saved, and you can create it in the catalogue from there if it pays.</p>
        <Link href={`/margins/check?company=${companyCode}`} className="btn-accent">Check a margin first</Link>
      </div>
      <div className="card space-y-2">
        <form className="flex flex-wrap items-end gap-2">
          <label><span className="label">Usual company</span>
            <select name="company" defaultValue={companyCode} className="input w-52">{companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
          </label>
          <button className="btn-ghost border border-slate-300 dark:border-slate-700">Change company</button>
        </form>
        {/* MRG-25 AC1: from the first letter typed, the catalogue's products are listed */}
        {!product && <div><span className="label">Product</span><PickProduct company={companyCode} /></div>}
        {product && <Link href={`/margins/new?company=${companyCode}`} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">Choose another product</Link>}
        {product && <p className="text-sm">Using <span className="tabular-nums text-xs text-slate-500">{product.cae_code}</span> <span className="font-medium">{product.name}</span>.</p>}
      </div>
      {/* MRG-25: the line opens once its product is chosen */}
      {product && <ProductForm key={`${companyCode}-${product?.id ?? ''}`} initial={initial} companies={companies} settings={settings} canEdit costNote={costNote} />}
    </div>
  );
}
