'use client';
import { companyOption } from '@/components/CompanySelect';
import { useActionState, useState } from 'react';
import { ParentField } from '@/components/ParentField';
import { LISTING_CHANNELS } from '@/lib/productEdit';
import { SKU_PLATFORMS } from '@/lib/productCost';
import { categoryChoices, type ProductCategory } from '@/lib/categories';
import { createVariant, deleteListing, deleteProductSku, saveListing, saveProductSku, updateProductDetails, type EditState } from '../editActions';

/** PRD-19: the forms on a product's page. Each row saves on its own. */
const Msg = ({ s }: { s: EditState }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">Saved</span> : null;
const ghost = 'btn-ghost border border-slate-300 py-1 dark:border-slate-700';

type Details = { id: number; name: string; parent_name: string | null; notes: string | null; variant_of: number | null; product_category_id: number | null;
  barcode: string | null; product_categories?: { label: string } | null };
export function DetailsForm({ p, edit, categories }: { p: Details; edit: boolean; categories: ProductCategory[] }) {
  const [s, action, pending] = useActionState(updateProductDetails, null);
  const [parent, setParent] = useState(p.parent_name ?? '');
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="product_id" value={p.id} />
      <label className="sm:col-span-2"><span className="label">Product name</span>
        <input name="name" defaultValue={p.name} required disabled={!edit} className="input w-full" /></label>
      {/* PRD-21: the parents already there, or + New parent… */}
      {/* PRD-24 AC1: a variant's parent and category are its parent product's */}
      <ParentField name="parent" label="Parent" value={parent} onChange={setParent} disabled={!edit || p.variant_of != null} />
      {p.variant_of != null ? (
        <div><span className="label">Category</span><div className="py-2 text-sm">{p.product_categories?.label ?? '—'} <span className="text-xs text-slate-500">(its parent product&apos;s)</span></div></div>
      ) : (
        <label><span className="label">Category</span>
          <select name="category" defaultValue={p.product_category_id ?? ''} disabled={!edit} className="input w-full">
            <option value="">Choose…</option>
            {categoryChoices(categories, p.product_category_id).map((c) => <option key={c.id} value={c.id}>{c.label}{c.active ? '' : ' (switched off)'}</option>)}
          </select></label>
      )}
      <label><span className="label">Barcode</span>
        <input name="barcode" defaultValue={p.barcode ?? ''} disabled={!edit} className="input w-full" inputMode="numeric" /></label>
      <label className="sm:col-span-2"><span className="label">Notes</span>
        <textarea name="notes" defaultValue={p.notes ?? ''} disabled={!edit} rows={2} className="input w-full" /></label>
      {edit && <div className="flex items-center gap-3 sm:col-span-2"><button className="btn" disabled={pending}>Save details</button><Msg s={s} /></div>}
    </form>
  );
}

type Listing = { id: number; company_code: string; channel: string; fnsku: string | null; asin: string | null; sku: string | null };

/** One listing (or, with no `l`, a new one). */
export function ListingForm({ productId, l, companies, edit, admin }: { productId: number; l?: Listing; companies: { code: string; name: string }[]; edit: boolean; admin: boolean }) {
  const [s, action, pending] = useActionState(saveListing, null);
  const [d, remove, removing] = useActionState(deleteListing, null);
  return (
    <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="product_id" value={productId} />
        {l && <input type="hidden" name="id" value={l.id} />}
        <label><span className="label text-xs">Company</span>
          <select name="company" defaultValue={l?.company_code ?? ''} disabled={!edit} className="input w-28 py-1">
            <option value="">—</option>
            {companies.map((c) => <option key={c.code} value={c.code}>{companyOption(c)}</option>)}
          </select></label>
        <label><span className="label text-xs">Channel</span>
          <select name="channel" defaultValue={l?.channel ?? 'FBA'} disabled={!edit} className="input w-28 py-1">
            {LISTING_CHANNELS.map((c) => <option key={c}>{c}</option>)}
          </select></label>
        <label><span className="label text-xs">FNSKU</span><input name="fnsku" defaultValue={l?.fnsku ?? ''} disabled={!edit} className="input w-32 py-1 uppercase" /></label>
        <label><span className="label text-xs">ASIN</span><input name="asin" defaultValue={l?.asin ?? ''} disabled={!edit} className="input w-32 py-1 uppercase" placeholder="B0…" /></label>
        <label><span className="label text-xs">SKU</span><input name="sku" defaultValue={l?.sku ?? ''} disabled={!edit} className="input w-36 py-1" /></label>
        {edit && <button className={ghost} disabled={pending}>{l ? 'Save' : 'Add listing'}</button>}
      </form>
      {l && admin && (
        <form action={remove} onSubmit={(e) => { if (!confirm('Remove this listing? Its FNSKU/ASIN will no longer find this product.')) e.preventDefault(); }}>
          <input type="hidden" name="product_id" value={productId} /><input type="hidden" name="id" value={l.id} />
          <button className="btn-ghost py-1 text-red-600" disabled={removing}>Remove</button>
        </form>
      )}
      <Msg s={d?.error ? d : s} />
    </div>
  );
}

/** Another platform's SKU (PRD-17). Staff add one; changing or removing a saved one is for admins. */
export function SkuForm({ productId, x, edit, admin }: { productId: number; x?: { id: number; platform: string; sku: string }; edit: boolean; admin: boolean }) {
  const [s, action, pending] = useActionState(saveProductSku, null);
  const [d, remove, removing] = useActionState(deleteProductSku, null);
  const can = x ? admin : edit;
  return (
    <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="product_id" value={productId} />
        {x && <input type="hidden" name="id" value={x.id} />}
        <label><span className="label text-xs">Platform</span>
          <select name="platform" defaultValue={x?.platform ?? ''} disabled={!can} className="input w-32 py-1">
            <option value="">—</option>
            {SKU_PLATFORMS.map((p) => <option key={p}>{p}</option>)}
            {x && !(SKU_PLATFORMS as readonly string[]).includes(x.platform) && <option>{x.platform}</option>}
          </select></label>
        <label><span className="label text-xs">SKU</span><input name="sku" defaultValue={x?.sku ?? ''} disabled={!can} className="input w-44 py-1" /></label>
        {can && <button className={ghost} disabled={pending}>{x ? 'Save' : 'Add SKU'}</button>}
      </form>
      {x && admin && (
        <form action={remove} onSubmit={(e) => { if (!confirm(`Remove the ${x.platform} SKU?`)) e.preventDefault(); }}>
          <input type="hidden" name="product_id" value={productId} /><input type="hidden" name="id" value={x.id} />
          <button className="btn-ghost py-1 text-red-600" disabled={removing}>Remove</button>
        </form>
      )}
      <Msg s={d?.error ? d : s} />
    </div>
  );
}

/** PRD-24: add a variant of this product (Pack of 2, Blue, 500 ml …). It gets this product's CAE ID with the next letter. */
export function AddVariantForm({ productId, count }: { productId: number; count: number }) {
  const [s, action, pending] = useActionState(createVariant, null);
  return (
    <form action={action} key={`${count}-${s?.ok ?? ''}`} className="flex flex-wrap items-end gap-2 pt-2">
      <input type="hidden" name="product_id" value={productId} />
      <label><span className="label text-xs">Variant *</span>
        <input name="label" className="input w-44 py-1" placeholder="Pack of 2, Blue…" aria-label="Variant" /></label>
      <label><span className="label text-xs">Single units in it</span>
        <input name="pack_size" inputMode="numeric" className="input w-24 py-1 text-right" placeholder="optional" aria-label="Single units in it" /></label>
      <label><span className="label text-xs">Barcode</span>
        <input name="barcode" inputMode="numeric" className="input w-40 py-1" placeholder="optional" aria-label="Barcode" /></label>
      <button className={ghost} disabled={pending}>+ Add variant</button>
      <span className="text-xs text-slate-500">Starts at this product&apos;s cost and courier × the single units (from &ldquo;Pack of N&rdquo; if left empty); add its ASIN/FNSKU and change its prices on its page.</span>
      <Msg s={s} />
    </form>
  );
}
