'use client';
import { useEffect, useState } from 'react';
import { parentKey, parentMatches } from '@/lib/catalogue';
import { allParents } from '@/app/(app)/products/actions';

const NEW = '__new__';

/** PRD-21: Parent (e.g. Dental, Electronics, Toys) is chosen from the parents already in the catalogue, or "+ New parent…".
 *  A new one is checked as it is typed against those already there, so the same parent isn't made twice. */
export function ParentField({ value, onChange, disabled, label = 'Parent (optional)', name }: {
  value: string; onChange: (v: string) => void; disabled?: boolean; label?: string; name?: string;
}) {
  const [parents, setParents] = useState<{ parent: string; products: number }[] | null>(null);
  const [typing, setTyping] = useState(false);
  useEffect(() => { allParents().then(setParents).catch(() => setParents([])); }, []);
  const known = (parents ?? []).find((p) => parentKey(p.parent) === parentKey(value) && p.parent === value.trim());
  // a value that isn't one of the list (e.g. typed before) is shown as a new parent
  const isNew = typing || (!!value.trim() && parents != null && !known);
  const m = parentMatches(parents ?? [], value);

  return (
    <div>
      <label><span className="label text-xs">{label}</span>
        <select className="input" disabled={disabled || parents == null} value={isNew ? NEW : value}
          onChange={(e) => { if (e.target.value === NEW) { setTyping(true); onChange(''); } else { setTyping(false); onChange(e.target.value); } }}>
          <option value="">{parents == null ? 'Loading…' : '— None —'}</option>
          {(parents ?? []).map((p) => <option key={p.parent} value={p.parent}>{p.parent} ({p.products})</option>)}
          <option value={NEW}>+ New parent…</option>
        </select></label>
      {name && <input type="hidden" name={name} value={m.exact ? m.exact.parent : value} />}
      {isNew && (
        <div className="mt-1 space-y-1">
          <input className="input" autoFocus={typing} value={value} disabled={disabled} placeholder="New parent, e.g. Dental" aria-label="New parent"
            onChange={(e) => onChange(e.target.value)} />
          {m.exact && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              &ldquo;{value.trim()}&rdquo; is already a parent: <b>{m.exact.parent}</b> ({m.exact.products} product{m.exact.products === 1 ? '' : 's'}). It will be saved as {m.exact.parent}.{' '}
              <button type="button" className="font-semibold underline" onClick={() => { setTyping(false); onChange(m.exact!.parent); }}>Use {m.exact.parent}</button>
            </div>
          )}
          {!m.exact && m.similar.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              Similar parents already there (use one if it is the same):{' '}
              {m.similar.map((p) => (
                <button key={p.parent} type="button" className="mr-2 font-semibold underline" onClick={() => { setTyping(false); onChange(p.parent); }}>{p.parent}</button>
              ))}
            </div>
          )}
          {!m.exact && !m.similar.length && value.trim() && <p className="text-xs text-emerald-700 dark:text-emerald-400">New parent: no similar parent in the catalogue.</p>}
        </div>
      )}
    </div>
  );
}
