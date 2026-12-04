'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createNotice, type CatalogueHit } from '@/lib/catalogue';
import { createCatalogueProduct, nextCaeCode, searchCatalogue } from '@/app/(app)/products/actions';

export type PickedProduct = { id: number; name: string; cae_code: string | null };

/** PRD-10: choose a product from the catalogue (search by name, CAE ID, FNSKU or ASIN). Nothing can be typed in freely.
 *  With allowCreate (New purchase, Product margins), a product that isn't there can be created, after a notice that it goes
 *  into the catalogue with its CAE ID. `name` puts the chosen product's id in the form. `find` looks a product up by
 *  FNSKU/ASIN and pre-selects it when there is exactly one match (Amazon removals). */
export function ProductPicker({ value, onChange, name, allowCreate, company, find, disabled, required }: {
  value: PickedProduct | null; onChange: (p: PickedProduct | null) => void; name?: string;
  allowCreate?: boolean; company?: string; find?: string; disabled?: boolean; required?: boolean;
}) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CatalogueHit[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const lastFind = useRef('');

  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    const t = setTimeout(() => start(async () => setHits(await searchCatalogue(q))), 250);
    return () => clearTimeout(t);
  }, [q]);

  // an FNSKU or ASIN typed elsewhere on the form pre-selects its product (to be confirmed)
  useEffect(() => {
    const f = (find ?? '').trim();
    if (!f || f.length < 6 || f === lastFind.current || value) return;
    lastFind.current = f;
    start(async () => {
      const r = await searchCatalogue(f);
      const exact = r.filter((h) => [h.fnsku, h.asin].some((x) => x && x.toUpperCase() === f.toUpperCase()));
      if (exact.length === 1) onChange({ id: exact[0].id, name: exact[0].name, cae_code: exact[0].cae_code });
    });
  }, [find, value, onChange]);

  async function create() {
    setErr(null);
    const nm = q.trim();
    const code = await nextCaeCode();
    if (!confirm(createNotice(nm, code))) return;
    const r = await createCatalogueProduct({ name: nm, company });
    if (r.error || !r.product) { setErr(r.error ?? 'Could not create the product.'); return; }
    onChange({ id: r.product.id, name: r.product.name, cae_code: r.product.cae_code });
    setQ(''); setHits([]);
  }

  if (value) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-700">
        {name && <input type="hidden" name={name} value={value.id} />}
        <span className="tabular-nums text-xs text-slate-500">{value.cae_code}</span>
        <span className="font-medium">{value.name}</span>
        {!disabled && <button type="button" onClick={() => onChange(null)} className="ml-auto text-xs text-indigo-600 hover:underline dark:text-indigo-400">Change</button>}
      </div>
    );
  }
  const exact = hits.some((h) => h.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <div className="space-y-1">
      {name && required && <input type="hidden" name={name} value="" />}
      <input value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled} className="input" placeholder="Search the catalogue: name, CAE ID, FNSKU or ASIN…" aria-label="Product" />
      {hits.length > 0 && (
        <ul className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => { onChange({ id: h.id, name: h.name, cae_code: h.cae_code }); setQ(''); setHits([]); }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="tabular-nums text-xs text-slate-500">{h.cae_code}</span> <span className="text-sm">{h.name}</span>
                {(h.fnsku || h.asin) && <span className="ml-1 text-xs text-slate-500">· {h.fnsku ?? h.asin}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && !busy && !hits.length && <p className="text-xs text-slate-500">Not in the catalogue{allowCreate ? '' : '. An admin adds products on Products.'}</p>}
      {allowCreate && q.trim().length >= 3 && !exact && (
        <button type="button" onClick={create} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">+ Create “{q.trim()}” as a new catalogue product</button>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
