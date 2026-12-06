'use client';
import { useEffect, useState } from 'react';
import { COST_CURRENCIES, CURRENCY_LABEL, SKU_PLATFORMS } from '@/lib/productCost';
import type { CatalogueHit } from '@/lib/catalogue';
import { searchCatalogue, searchParents } from '@/app/(app)/products/actions';

export interface NewProductValues {
  parent: string; name: string; productCost: string; productCurrency: string; courierCost: string; courierCurrency: string;
  company: string; fnsku: string; asin: string; sku: string; skus: { platform: string; sku: string }[];
}
export const blankProduct = (company = '', name = ''): NewProductValues => ({
  parent: '', name, productCost: '', productCurrency: 'INR', courierCost: '', courierCurrency: 'INR', company, fnsku: '', asin: '', sku: '', skus: [],
});

/** PRD-15 / PRD-16 / PRD-17: the fields for a new catalogue product, the same wherever a product is created (Products catalogue,
 *  New purchase, Product margins). Product cost and courier per unit are required; ASIN, FNSKU and SKUs are optional.
 *  As the name is typed, products already in the catalogue are listed, so the same product isn't created twice. */
export function NewProductFields({ v, set, companies }: { v: NewProductValues; set: (v: NewProductValues) => void; companies?: { code: string; name: string }[] }) {
  const [already, setAlready] = useState<CatalogueHit[]>([]);
  // PRD-18: the parents already in the catalogue, from the first letter typed
  const [parents, setParents] = useState<{ parent: string; products: number }[]>([]);
  const [parentOpen, setParentOpen] = useState(false);
  useEffect(() => {
    if (!v.parent.trim()) { setParents([]); return; }
    const t = setTimeout(async () => setParents(await searchParents(v.parent)), 200);
    return () => clearTimeout(t);
  }, [v.parent]);
  const exactParent = parents.some((p) => p.parent.toLowerCase() === v.parent.trim().toLowerCase());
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
        <div className="relative">
          <label><span className="label text-xs">Parent (brand / range, optional)</span>
            <input className="input" value={v.parent} autoComplete="off" onChange={(e) => { set({ ...v, parent: e.target.value }); setParentOpen(true); }}
              onBlur={() => setTimeout(() => setParentOpen(false), 150)} onFocus={() => setParentOpen(true)} /></label>
          {parentOpen && parents.length > 0 && !(exactParent && parents.length === 1) && (
            <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900">
              <li className="px-3 py-1 text-xs font-medium text-slate-500">Parents already in the catalogue</li>
              {parents.map((p) => (
                <li key={p.parent}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { set({ ...v, parent: p.parent }); setParentOpen(false); }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800">{p.parent} <span className="text-xs text-slate-500">· {p.products} product{p.products === 1 ? '' : 's'}</span></button></li>
              ))}
            </ul>
          )}
        </div>
        <label className="lg:col-span-3"><span className="label text-xs">Product name (child) *</span>
          <input className="input" value={v.name} onChange={f('name')} autoComplete="off" /></label>
      </div>
      {already.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          <div className="font-medium">Already in the catalogue:</div>
          <ul className="text-xs">{already.slice(0, 8).map((h) => (
            <li key={h.id}><span className="tabular-nums text-slate-500">{h.cae_code}</span> {h.parent_name ? <span className="text-slate-500">{h.parent_name} · </span> : null}{h.name}</li>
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
      </div>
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
