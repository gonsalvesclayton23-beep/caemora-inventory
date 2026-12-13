'use client';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import { money, monthLabel } from '@/lib/format';
import { UnitCostForm } from './UnitCostForm';
import { CaeCode } from '@/components/CaeCode';
import { TreeBranch, TreeStart } from '@/components/TreeLink';
import { VARIANT_BADGE, VARIANT_ROW } from '@/lib/variants';

/** PRD-26: the catalogue as parent products with their variants under them. A parent's variants are folded away (▸ 3 variants)
 *  until opened; when searching or filtering they are open, so what matched is in view. */
export type CatalogueRow = {
  id: number; cae_code: string; parent_name: string | null; name: string; category: string; notes: string | null;
  variant_of: number | null; variant_label: string | null; category_label: string | null;
  agreed_unit_price: number | null; agreed_price_currency: string; agreed_courier_per_unit: number | null; agreed_courier_currency: string;
  last: { unit_price: number; courier_per_unit: number; currency: string; period_month: string } | null;
};

export function CatalogueTable({ tree, admin, openAll }: { tree: { row: CatalogueRow; variants: CatalogueRow[] }[]; admin: boolean; openAll: boolean }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(openAll ? tree.map((t) => t.row.id) : []));
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const withKids = tree.filter((t) => t.variants.length);
  const allOpen = withKids.length > 0 && withKids.every((t) => open.has(t.row.id));
  return (
    <div className="card overflow-x-auto">
      {withKids.length > 0 && (
        <div className="mb-2 flex justify-end">
          <button type="button" className="btn-ghost text-xs" onClick={() => setOpen(new Set(allOpen ? [] : withKids.map((t) => t.row.id)))}>
            {allOpen ? 'Fold all variants' : 'Show all variants'}</button>
        </div>
      )}
      <table className="table">
        <thead><tr><th>CAE ID</th><th>Category</th><th>Parent</th><th>Product</th><th>Last bought</th><th className="num">Agreed cost / unit</th></tr></thead>
        <tbody>
          {tree.map(({ row, variants }) => (
            <Fragment key={row.id}>
              <Row p={row} admin={admin} toggle={variants.length ? () => toggle(row.id) : undefined} open={open.has(row.id)} count={variants.length} />
              {open.has(row.id) && variants.map((v, i) => <Row key={v.id} p={v} admin={admin} child last={i === variants.length - 1} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ p, admin, child, last, toggle, open, count }: { p: CatalogueRow; admin: boolean; child?: boolean; last?: boolean; toggle?: () => void; open?: boolean; count?: number }) {
  const l = p.last;
  return (
    // PRD-27: a variant's row is amber so it stands out
    <tr className={p.variant_of != null ? VARIANT_ROW : ''}>
      {/* PRD-28: lines and arrows from the parent down to each of its variants, like a process map */}
      {/* the room for the lines is set here: the table's own cell padding would win over a class */}
      <td className="relative whitespace-nowrap" style={child ? { paddingLeft: 48 } : open && toggle ? { paddingLeft: 32 } : undefined}>
        {!child && open && toggle && <TreeStart />}
        {child && <TreeBranch last={Boolean(last)} />}
        <CaeCode code={p.cae_code} />
      </td>
      <td className="text-xs text-slate-600">{child ? '' : p.category_label ?? '—'}</td>
      <td className="text-sm text-slate-600">{child ? '' : p.parent_name ?? '—'}</td>
      <td>
        {child && <span className={`mr-2 ${VARIANT_BADGE}`}>↳ {p.variant_label}</span>}
        {!child && p.variant_of != null && <span className={`mr-2 ${VARIANT_BADGE}`}>Variant: {p.variant_label}</span>}
        {/* PRD-19: opens the product's page, where it is edited */}
        <Link href={`/products/${p.id}`} className="font-medium text-indigo-700 hover:underline dark:text-indigo-300">{p.name}</Link>
        {p.category === 'consumable' && <span className="ml-2 text-xs text-slate-500">consumable</span>}
        {toggle && (
          <button type="button" onClick={toggle} aria-expanded={open} className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50">
            {open ? '▾' : '▸'} {count} variant{count === 1 ? '' : 's'}</button>
        )}
        {p.notes && <div className="max-w-md truncate text-xs text-slate-400" title={p.notes}>{p.notes}</div>}
      </td>
      <td className="whitespace-nowrap text-xs">{l ? <>{money(l.unit_price, l.currency as any)} + {money(l.courier_per_unit, l.currency as any)}<div className="text-slate-500">{monthLabel(l.period_month)}</div></> : '—'}</td>
      <td className="num">
        {admin ? <UnitCostForm p={p as any} /> : <div className="text-xs">
          <div>Product {p.agreed_unit_price != null ? money(p.agreed_unit_price, p.agreed_price_currency as any) : '—'}</div>
          <div>Courier {p.agreed_courier_per_unit != null ? money(p.agreed_courier_per_unit, p.agreed_courier_currency as any) : '—'}</div></div>}
      </td>
    </tr>
  );
}
