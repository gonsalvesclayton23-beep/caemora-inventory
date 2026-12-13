'use client';
import { useEffect, useState } from 'react';
import { COST_CURRENCIES, CURRENCY_LABEL, SKU_PLATFORMS } from '@/lib/productCost';
import type { CatalogueHit } from '@/lib/catalogue';
import { productCategories, searchCatalogue } from '@/app/(app)/products/actions';
import { categoryChoices, type ProductCategory } from '@/lib/categories';
import { ParentField } from './ParentField';
import { CaeCode } from './CaeCode';

export interface NewProductValues {
  parent: string; name: string; productCost: string; productCurrency: string; courierCost: string; courierCurrency: string;
  company: string; fnsku: string; asin: string; sku: string; skus: { platform: string; sku: string }[];
  categoryId: string; barcode: string; variants: string;   // PRD-23 / PRD-24
}
export const blankProduct = (company = '', name = ''): NewProductValues => ({
  parent: '', name, productCost: '', productCurrency: 'INR', courierCost: '', courierCurrency: 'INR', company, fnsku: '', asin: '', sku: '', skus: [],
  categoryId: '', barcode: '', variants: '',
});

/** PRD-15 / PRD-16 / PRD-17: the fields for a new catalogue product, the same wherever a product is created (Products catalogue,
 *  New purchase, Product margins). Product cost and courier per unit are required; ASIN, FNSKU and SKUs are optional.
 *  As the name is typed, products already in the catalogue are listed, so the same product isn't created twice. */
export function NewProductFields({ v, set, companies }: { v: NewProductValues; set: (v: NewProductValues) => void; companies?: { code: string; name: string }[] }) {
  const [already, setAlready] = useState<CatalogueHit[]>([]);
  const [cats, setCats] = useState<ProductCategory[]>([]);
  useEffect(() => { productCategories().then(setCats); }, []);   // PRD-23: the super admin's list
  useEffect(() => {
    if (!v.name.trim()) { setAlready([]); return; }
    const t = setTimeout(async () => setAlready(await searchCatalogue(v.name)), 250);
    return () => clearTimeout(t);
  }, [v.name]);
  const f = (k: keyof NewProductValues) => (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value });
  const money = (k: 'productCost' | 'courierCost', c: 'productCurrency' | 'courierCurrency', label: string) => (
    <label><span className="label text-xs">{label} *</span>
      <div className="flex gap-1">
        <input className="input text-right" inputMode="decimal" value={v[k]} onChange={f(k)} aria-label={label} />
        <select className="input w-28" value={v[c]} onChange={f(c)} aria-label={`${label} currency`}>
          {COST_CURRENCIES.map((x) => <option key={x} value={x}>{CURRENCY_LABEL[x]}</option>)}
        </select>
      </div>
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {/* PRD-23 AC2: every product has a category */}
        <label><span className="label text-xs">Category *</span>
          <select className="input" value={v.categoryId} onChange={f('categoryId')} aria-label="Category">
            <option value="">Choose…</option>
            {categoryChoices(cats).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select></label>
        {/* PRD-21: chosen from the parents already there, or + New parent… (checked against them as it is typed) */}
        <ParentField label="Parent (brand / range, optional)" value={v.parent} onChange={(parent) => set({ ...v, parent })} />
        <label className="lg:col-span-2"><span className="label text-xs">Product name *</span>
          <input className="input" value={v.name} onChange={f('name')} autoComplete="off" /></label>
      </div>
      {already.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <div className="font-medium">Already in the catalogue:</div>
          <ul className="text-xs">{already.slice(0, 8).map((h) => (
            <li key={h.id}><CaeCode code={h.cae_code} /> {h.parent_name ? <span className="text-slate-500">{h.parent_name} · </span> : null}{h.name}</li>
          ))}</ul>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {money('productCost', 'productCurrency', 'Product cost per unit')}
        {money('courierCost', 'courierCurrency', 'Courier per unit')}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {companies && (
          <label><span className="label text-xs">Company (for the Amazon listing)</span>
            <select className="input" value={v.company} onChange={f('company')}>
              {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select></label>
        )}
        <label><span className="label text-xs">FNSKU (optional)</span><input className="input uppercase" value={v.fnsku} onChange={f('fnsku')} /></label>
        <label><span className="label text-xs">ASIN (optional)</span><input className="input uppercase" value={v.asin} onChange={f('asin')} /></label>
        <label><span className="label text-xs">Amazon SKU (optional)</span><input className="input" value={v.sku} onChange={f('sku')} /></label>
        <label><span className="label text-xs">Barcode (optional)</span><input className="input" value={v.barcode} onChange={f('barcode')} inputMode="numeric" /></label>
      </div>
      {/* PRD-24 AC1: its variants, each kept under it with this product's CAE ID and a letter (CAE-00001-A, -B …) */}
      <label className="block"><span className="label text-xs">Variants (optional): pack sizes, quantities or other variations, separated by commas</span>
        <input className="input" value={v.variants} onChange={f('variants')} placeholder="e.g. Pack of 2, Pack of 3, Blue" aria-label="Variants" />
        <span className="text-xs text-slate-500">This product is the single unit that is bought. Each variant gets this product&apos;s CAE ID with a letter (A, B, C … in this order) and starts at its cost × the pack size; add its own FNSKU/ASIN, barcode and prices on its page.</span>
      </label>
      <div className="space-y-1">
        <span className="label text-xs">Other platforms&apos; SKUs (optional)</span>
        {v.skus.map((s, i) => (
          <div key={i} className="flex gap-1">
            <select className="input w-40" value={s.platform} aria-label="Platform"
              onChange={(e) => set({ ...v, skus: v.skus.map((x, j) => (j === i ? { ...x, platform: e.target.value } : x)) })}>
              {SKU_PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input className="input" value={s.sku} aria-label={`${s.platform} SKU`} placeholder={`${s.platform} SKU`}
              onChange={(e) => set({ ...v, skus: v.skus.map((x, j) => (j === i ? { ...x, sku: e.target.value } : x)) })} />
            <button type="button" className="btn-ghost text-xs" onClick={() => set({ ...v, skus: v.skus.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400"
          onClick={() => set({ ...v, skus: [...v.skus, { platform: SKU_PLATFORMS.find((p) => !v.skus.some((s) => s.platform === p)) ?? 'Other', sku: '' }] })}>
          + Add a SKU (eBay, Etsy, Shopify…)
        </button>
      </div>
    </div>
  );
}
