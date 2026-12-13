'use client';
import { useActionState } from 'react';
import { addCategory, renameCategory, setCategoryActive, type CategoryState } from '../categoryActions';

const Msg = ({ s }: { s: CategoryState }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.ok}</span> : null;

/** PRD-23 AC3: the super admin adds a category. */
export function AddCategoryForm() {
  const [s, action, pending] = useActionState(addCategory, null);
  return (
    <form action={action} className="card flex flex-wrap items-end gap-2">
      <label><span className="label text-xs">New category</span>
        <input name="label" className="input w-72" placeholder="e.g. Drones" key={s?.ok ?? ''} /></label>
      <button className="btn" disabled={pending}>+ Add category</button>
      <Msg s={s} />
    </form>
  );
}

export function CategoryRow({ c, products, edit }: { c: { id: number; label: string; active: boolean }; products: number; edit: boolean }) {
  const [s, rename, saving] = useActionState(renameCategory, null);
  const [t, toggle, toggling] = useActionState(setCategoryActive, null);
  return (
    <tr className={c.active ? '' : 'text-slate-400'}>
      <td>
        {edit ? (
          <form action={rename} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={c.id} />
            <input name="label" defaultValue={c.label} className="input w-72 py-1" aria-label={`Rename ${c.label}`} />
            <button className="btn-ghost border border-slate-300 py-1 dark:border-slate-700" disabled={saving}>Save</button>
            {!c.active && <span className="text-xs">switched off</span>}
            <Msg s={t?.error ? t : s} />
          </form>
        ) : <>{c.label}{!c.active && <span className="ml-2 text-xs">switched off</span>}</>}
      </td>
      <td className="num tabular-nums">{products}</td>
      {edit && (
        <td>
          <form action={toggle}>
            <input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={String(!c.active)} />
            <button className="btn-ghost py-1 text-xs" disabled={toggling}>{c.active ? 'Switch off' : 'Switch on'}</button>
          </form>
        </td>
      )}
    </tr>
  );
}
