'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CatalogueHit } from '@/lib/catalogue';
import { searchCatalogue } from './actions';
import { CaeCode } from '@/components/CaeCode';

/** PRD-15 AC1: search the catalogue by name, parent or CAE ID; from the first letter typed, the products already there are listed. */
export function CatalogueSearch({ q, company, category }: { q?: string; company?: string; category?: string }) {
  const router = useRouter();
  const [text, setText] = useState(q ?? '');
  const [hits, setHits] = useState<CatalogueHit[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!text.trim() || text === (q ?? '')) { setHits([]); return; }
    const t = setTimeout(async () => { setHits(await searchCatalogue(text)); setOpen(true); }, 200);
    return () => clearTimeout(t);
  }, [text, q]);
  const go = (term: string) => {
    const p = new URLSearchParams();
    if (term.trim()) p.set('q', term.trim());
    if (company) p.set('company', company);
    if (category) p.set('category', category);
    setOpen(false);
    router.push(`/products${p.size ? `?${p}` : ''}`);
  };
  return (
    <div className="relative max-w-xl flex-1">
      <input name="q" value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setOpen(true)} autoComplete="off"
        placeholder="Start typing: product, parent or CAE ID…" className="input" aria-label="Search the catalogue" />
      {open && hits.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-80 w-full divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
          <li className="px-3 py-1 text-xs font-medium text-slate-500">Already in the catalogue</li>
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => { setText(h.cae_code); go(h.cae_code); }} className="w-full px-3 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                <CaeCode code={h.cae_code} />{' '}
                {h.parent_name && <span className="text-xs text-slate-500">{h.parent_name} · </span>}<span className="text-sm">{h.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
