import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin, isStaff, isSuperAdmin } from '@/lib/auth';
import { referenceData } from '@/lib/data';
import { createClient } from '@/lib/supabase/server';
import { money, monthLabel } from '@/lib/format';
import { LockedCost } from '../UnitCostForm';
import { CaeCode } from '@/components/CaeCode';
import { TreeBranch, TreeStart } from '@/components/TreeLink';
import { VARIANT_BADGE, VARIANT_ROW } from '@/lib/variants';
import { AddVariantForm, DetailsForm, ListingForm, SkuForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Product' };

/** PRD-19: one catalogue product, opened from Products catalogue. Staff edit its details, listings and other SKUs here. */
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isFinite(id)) notFound();
  const me = await getProfile();
  const supabase = await createClient();
  const [{ data: p }, { companies }, { data: margins }, { data: recent }, { data: waitingCost }] = await Promise.all([
    supabase.from('products')
      .select('id, cae_code, parent_name, name, category, notes, active, variant_of, pack_size, variant_label, variant_seq, product_category_id, barcode, product_categories(label), agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, listings(id, company_code, channel, fnsku, asin, sku), product_skus(id, platform, sku)')
      .eq('id', id).maybeSingle(),
    referenceData(),
    supabase.from('margin_products').select('id, name').eq('product_id', id).order('id'),
    supabase.from('purchase_lines').select('unit_price, courier_per_unit, currency, period_month').eq('product_id', id)
      .order('period_month', { ascending: false }).order('id', { ascending: false }).limit(1),
    // PRD-29: a change to its cost waiting for the super admin
    supabase.from('price_change_requests').select('id').eq('kind', 'rate_card').eq('entity_id', id).eq('status', 'pending').limit(1),
  ]);
  if (!p) notFound();
  // PRD-22: its packs, or the single product it is a pack of
  // PRD-24: its variants in letter order (switched-off ones too: their letters are never given again)
  const [{ data: packs }, { data: base }, { data: cats }] = await Promise.all([
    supabase.from('products').select('id, cae_code, name, variant_label, pack_size, active').eq('variant_of', id).order('variant_seq'),
    p.variant_of ? supabase.from('products').select('id, cae_code, name').eq('id', p.variant_of).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('product_categories').select('id, label, active, sort_order').order('sort_order'),
  ]);
  const edit = isStaff(me);
  const listings = [...((p as any).listings ?? [])].sort((a: any, b: any) => a.id - b.id);
  const skus = [...((p as any).product_skus ?? [])].sort((a: any, b: any) => a.id - b.id);
  const last = recent?.[0];

  return (
    <div className="space-y-4">
      <div>
        <Link href="/products" className="text-sm text-slate-500 hover:underline">← Products catalogue</Link>
        <h1 className="text-2xl font-semibold"><CaeCode code={p.cae_code} className="mr-2 align-middle text-base font-normal" />{p.name}
          {/* PRD-27: a variant says so, in amber */}
          {p.variant_of != null && <span className={`ml-2 align-middle ${VARIANT_BADGE}`}>Variant: {p.variant_label}</span>}</h1>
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
        <DetailsForm p={p as any} edit={edit} categories={(cats ?? []) as any[]} />
      </section>

      {/* PRD-24 (was PRD-22's packs): the variants under this parent, or the parent this variant belongs to */}
      <section className={`card p-4 ${base ? VARIANT_ROW : ''}`}>
        <h2 className="font-semibold">Variants</h2>
        {base ? (
          <p className="text-sm">Variant <b>{p.variant_label}</b>{p.pack_size ? <> ({p.pack_size} single units)</> : null} of <Link href={`/products/${base.id}`} className="text-indigo-600 hover:underline dark:text-indigo-400"><span className="tabular-nums text-xs text-slate-500">{base.cae_code}</span> {base.name}</Link>. Its category and parent come from that product; it is bought as that product (PRD-25). Add more variants there.</p>
        ) : <>
          <p className="text-xs text-slate-500">Pack sizes, quantities or other variations of this product. Each has this product&apos;s CAE ID with a letter (A, B, C … in the order added, never given again), its own name, barcode, listings, prices and stock. This product is the single unit that is bought.</p>
          {(packs ?? []).length ? (
            // PRD-28: this product at the top, lines and arrows down to each variant
            <div className="mt-2 text-sm">
              <div className="relative py-1 pl-8"><TreeStart at={14} /><CaeCode code={p.cae_code} className="mr-2" /><span className="font-medium">{p.name}</span> <span className="text-xs text-slate-500">(parent, bought as the single unit)</span></div>
              <ul>{(packs ?? []).map((v: any, i: number, all: any[]) => (
                <li key={v.id} className="relative py-1 pl-12"><TreeBranch last={i === all.length - 1} at={14} />
                  <span className={`inline-block rounded px-2 py-0.5 ${VARIANT_ROW}`}><CaeCode code={v.cae_code} className="mr-2" />
                  <span className={`mr-2 ${VARIANT_BADGE}`}>{v.variant_label}</span>
                  <Link href={`/products/${v.id}`} className="hover:underline">{v.name}</Link>{!v.active && <span className="ml-1 text-xs text-amber-700">(discontinued)</span>}</span></li>
              ))}</ul>
            </div>
          ) : <p className="mt-1 text-sm text-slate-500">No variants yet.</p>}
          {edit && <AddVariantForm productId={p.id} count={(packs ?? []).length} />}
        </>}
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
        {/* PRD-29: locked once entered; the super admin changes it, anyone else on the team asks */}
        <div className="max-w-sm"><LockedCost p={p as any} admin={isAdmin(me)} superAdmin={isSuperAdmin(me)} staff={isStaff(me)} waiting={!!waitingCost?.length} /></div>
      </section>
    </div>
  );
}
