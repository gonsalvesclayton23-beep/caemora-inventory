import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { money, monthLabel } from '@/lib/format';
import { UnitCostForm } from '../UnitCostForm';
import { DetailsForm, ListingForm, SkuForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Product' };

/** PRD-19: one catalogue product, opened from Products catalogue. Staff edit its details, listings and other SKUs here. */
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isFinite(id)) notFound();
  const me = await getProfile();
  const supabase = await createClient();
  const [{ data: p }, { companies }, { data: margins }, { data: recent }] = await Promise.all([
    supabase.from('products')
      .select('id, cae_code, parent_name, name, category, notes, active, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, listings(id, company_code, channel, fnsku, asin, sku), product_skus(id, platform, sku)')
      .eq('id', id).maybeSingle(),
    referenceData(),
    supabase.from('margin_products').select('id, name').eq('product_id', id).order('id'),
    supabase.from('purchase_lines').select('unit_price, courier_per_unit, currency, period_month').eq('product_id', id)
      .order('period_month', { ascending: false }).order('id', { ascending: false }).limit(1),
  ]);
  if (!p) notFound();
  const edit = isStaff(me);
  const listings = [...((p as any).listings ?? [])].sort((a: any, b: any) => a.id - b.id);
  const skus = [...((p as any).product_skus ?? [])].sort((a: any, b: any) => a.id - b.id);
  const last = recent?.[0];

  return (
    <div className="space-y-4">
      <div>
        <Link href="/products" className="text-sm text-slate-500 hover:underline">← Products catalogue</Link>
        <h1 className="text-2xl font-semibold"><span className="mr-2 text-base font-normal tabular-nums text-slate-500">{p.cae_code}</span>{p.name}</h1>
        {!p.active && <p className="text-sm text-amber-700">Switched off: not shown in the catalogue or the product pickers.</p>}
        <div className="mt-1 flex flex-wrap gap-3 text-sm">
          <Link href={`/inventory/${p.id}`} className="text-indigo-600 hover:underline">Stock</Link>
          {(margins ?? []).map((m: any) => <Link key={m.id} href={`/margins/${m.id}`} className="text-indigo-600 hover:underline">Margin line</Link>)}
          <span className="text-slate-500">Last bought: {last ? <>{money(last.unit_price, last.currency)} + {money(last.courier_per_unit, last.currency)} courier ({monthLabel(last.period_month)})</> : '—'}</span>
        </div>
      </div>
      {!edit && <p className="text-sm text-slate-500">Read only: only staff can change a product.</p>}

      <section className="card space-y-2 p-4">
        <h2 className="font-semibold">Details</h2>
        <DetailsForm p={p as any} edit={edit} />
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">Listings</h2>
        <p className="text-xs text-slate-500">Each company&apos;s FNSKU, ASIN and SKU. A code already on another product is refused.{isAdmin(me) ? '' : ' Only an admin can remove one.'}</p>
        {listings.map((l: any) => <ListingForm key={l.id} productId={p.id} l={l} companies={companies} edit={edit} admin={isAdmin(me)} />)}
        {edit && <ListingForm key={`new-${listings.length}`} productId={p.id} companies={companies} edit={edit} admin={isAdmin(me)} />}
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">Other platforms&apos; SKUs</h2>
        <p className="text-xs text-slate-500">One per platform.{isAdmin(me) ? '' : ' Only an admin can change or remove a saved one.'}</p>
        {skus.map((x: any) => <SkuForm key={x.id} productId={p.id} x={x} edit={edit} admin={isAdmin(me)} />)}
        {edit && <SkuForm key={`new-${skus.length}`} productId={p.id} edit={edit} admin={isAdmin(me)} />}
        {!skus.length && !edit && <p className="text-sm text-slate-500">None.</p>}
      </section>

      <section className="card p-4">
        <h2 className="font-semibold">Agreed cost / unit</h2>
        {isAdmin(me) ? <div className="max-w-sm"><UnitCostForm p={p as any} /></div> : <div className="text-sm">
          <div>Product {p.agreed_unit_price != null ? money(p.agreed_unit_price, p.agreed_price_currency) : '—'}</div>
          <div>Courier {p.agreed_courier_per_unit != null ? money(p.agreed_courier_per_unit, p.agreed_courier_currency) : '—'}</div></div>}
      </section>
    </div>
  );
}
