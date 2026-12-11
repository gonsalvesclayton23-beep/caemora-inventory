'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { createNotice, type CatalogueHit } from '@/lib/catalogue';
import { blankProduct, NewProductFields, type NewProductValues } from './NewProductFields';
import { createCatalogueProduct, nextCaeCode, searchCatalogue } from '@/app/(app)/products/actions';

export type PickedProduct = { id: number; name: string; cae_code: string | null };

/** PRD-10: choose a product from the catalogue (search by name, CAE ID, FNSKU or ASIN). Nothing can be typed in freely.
 *  With allowCreate (New purchase, Product margins), a product that isn't there can be created, after a notice that it goes
 *  into the catalogue with its CAE ID, with its cost and courier per unit (PRD-16). `name` puts the chosen product's id in the form. `find` looks a product up by
 *  FNSKU/ASIN and pre-selects it when there is exactly one match (Amazon removals). */
export function ProductPicker({ value, onChange, name, allowCreate, checkHref, company, find, disabled, required }: {
  value: PickedProduct | null; onChange: (p: PickedProduct | null) => void; name?: string;
  allowCreate?: boolean; company?: string;
  /** MRG-26: where to check the margin of a product that isn't in the catalogue (instead of creating it) */
  checkHref?: (q: string) => string; find?: string; disabled?: boolean; required?: boolean;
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

  // PRD-16: creating a product asks for its cost and courier per unit (required), as on the Products catalogue
  const [draft, setDraft] = useState<NewProductValues | null>(null);
  const [nextCode, setNextCode] = useState('');
  async function startCreate() {
    setErr(null);
    setNextCode(await nextCaeCode());
    setDraft({ ...blankProduct(company ?? '', q.trim()) });
  }
  function create() {
    if (!draft) return;
    if (!confirm(createNotice(draft.name || q, nextCode))) return;
    start(async () => {
      const r = await createCatalogueProduct(draft);
      if (r.error || !r.product) { setErr(r.error ?? 'Could not create the product.'); return; }
      onChange({ id: r.product.id, name: r.product.name, cae_code: r.product.cae_code });
      setQ(''); setHits([]); setDraft(null);
    });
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
      <input value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled} className="input" placeholder="Start typing: name, parent, CAE ID, FNSKU or ASIN…" aria-label="Product" />
      {hits.length > 0 && (
        <ul className="max-h-64 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => { onChange({ id: h.id, name: h.name, cae_code: h.cae_code }); setQ(''); setHits([]); }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="tabular-nums text-xs text-slate-500">{h.cae_code}</span> {h.parent_name && <span className="text-xs text-slate-500">{h.parent_name} · </span>}<span className="text-sm">{h.name}</span>
                {(h.fnsku || h.asin) && <span className="ml-1 text-xs text-slate-500">· {h.fnsku ?? h.asin}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && !busy && !hits.length && <p className="text-xs text-slate-500">Not in the catalogue{allowCreate || checkHref ? '' : '. An admin adds products on Products.'}</p>}
      {checkHref && q.trim().length >= 2 && !exact && !busy && (
        <a href={checkHref(q.trim())} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">Check the margin for “{q.trim()}” first (nothing is saved)</a>
      )}
      {allowCreate && !draft && q.trim().length >= 3 && !exact && (
        <button type="button" onClick={startCreate} className="text-sm text-indigo-600 hover:underline dark:text-indigo-400">+ Create “{q.trim()}” as a new catalogue product</button>
      )}
      {draft && (
        <div className="space-y-2 rounded-lg border border-indigo-200 p-3 dark:border-indigo-900">
          <p className="text-sm">New catalogue product: it gets the ID {nextCode}. Product cost and courier per unit are required.</p>
          <NewProductFields v={draft} set={setDraft} />
          <div className="flex gap-2">
            <button type="button" className="btn" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create product'}</button>
            <button type="button" className="btn-ghost" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
      {err && <p className="text-sm text-red-600">{err}</p>}
    </div>
  );
}
