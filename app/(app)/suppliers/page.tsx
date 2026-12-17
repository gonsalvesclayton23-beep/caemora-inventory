import Link from 'next/link';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { kindLabel, SUPPLIER_COUNTRIES, SUPPLIER_KINDS, supplierRegions } from '@/lib/suppliers';
import { SupplierMap } from '@/components/SupplierMap';
import { NewSupplierForm } from './forms';
import { SuppliersTabs } from './SuppliersTabs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Suppliers' };

/** SUP-13: the supplier catalogue: manufacturers, suppliers, couriers… each with its own page. Admins and the India team add
 *  suppliers; only admins edit them or switch them off (on the supplier's page). */
export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; off?: string; country?: string }> }) {
  const { q, kind, off, country } = await searchParams;
  const me = await getProfile();
  const supabase = await createClient();
  let query = supabase.from('vendors').select('*').order('active', { ascending: false }).order('name');
  if (q) { const s = q.replace(/[%,()]/g, ' ').trim(); query = query.or(`name.ilike.%${s}%,code.ilike.${s}%,specialities.ilike.%${s}%,city.ilike.%${s}%`); }
  if (kind) query = query.eq('kind', kind);
  if (!off) query = query.eq('active', true);
  // SUP-15 AC3: one country's suppliers ("none" = no country set)
  if (country === 'none') query = query.is('country', null);
  else if (country) query = query.eq('country', country);
  const [{ data: vendors }, { data: used }, { data: docs }, { data: all }] = await Promise.all([
    query,
    supabase.from('purchase_lines').select('vendor_id').limit(20000),
    supabase.from('v_supplier_documents').select('vendor_id, expiry'),
    supabase.from('vendors').select('id, name, kind, country').eq('active', true).order('name'),
  ]);
  const lines = new Map<number, number>();
  for (const u of used ?? []) lines.set(u.vendor_id, (lines.get(u.vendor_id) ?? 0) + 1);
  const papers = new Map<number, { n: number; expired: number }>();
  for (const d of docs ?? []) {
    const p = papers.get(d.vendor_id) ?? { n: 0, expired: 0 };
    p.n += 1; if (d.expiry === 'expired') p.expired += 1;
    papers.set(d.vendor_id, p);
  }
  const names = new Map((all ?? []).map((v: any) => [v.id, v.name]));
  const couriers = (all ?? []).filter((v: any) => v.kind === 'courier').map((v: any) => ({ id: v.id, name: v.name }));
  const regions = supplierRegions(((all ?? []) as any[]), lines);
  const href = (c: string | null) => `/suppliers?${new URLSearchParams({ ...(q ? { q } : {}), ...(kind ? { kind } : {}), ...(off ? { off } : {}), ...(c ? { country: c } : {}) })}`;
  const countryName = (c: string | null) => SUPPLIER_COUNTRIES.find((x) => x.key === c)?.label ?? c ?? '—';

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Suppliers</h1>
        <p className="text-sm text-slate-500">Everyone you deal with: manufacturers, suppliers and couriers. Open one for its details, paperwork and what you buy from it, and to start a new purchase from it. A supplier is never deleted: switch it off and it stops appearing on New purchase.</p>
      </header>
      <SuppliersTabs active="catalogue" admin={isAdmin(me)} />
      <SupplierMap regions={regions} chosen={country} href={href} />
      <form className="flex flex-wrap items-center gap-2">
        {country && <input type="hidden" name="country" value={country} />}
        <input name="q" defaultValue={q} placeholder="Search name, ID, speciality or city…" className="input max-w-md" />
        <select name="kind" defaultValue={kind ?? ''} className="input w-48">
          <option value="">All types</option>{SUPPLIER_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="off" value="1" defaultChecked={!!off} /> Show switched off</label>
        <button className="btn">Search</button>
      </form>
      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>ID</th><th>Supplier</th><th>Type</th><th>Specialises in</th><th>Country</th><th className="num">Lead time</th><th>Contact</th><th>Paperwork</th><th className="num">Purchase lines</th></tr></thead>
          <tbody>{(vendors ?? []).map((v: any) => {
            const p = papers.get(v.id);
            return (
              <tr key={v.id} className="align-top">
                <td className="whitespace-nowrap font-mono text-xs">{v.code}</td>
                <td>
                  <Link href={`/suppliers/${v.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">{v.name}</Link>
                  {!v.active && <span className="ml-2 text-xs text-slate-500">(switched off)</span>}
                  {v.aliases?.length > 0 && <div className="text-xs text-slate-500">Also: {v.aliases.join(', ')}</div>}
                  {v.courier_vendor_id && <div className="text-xs text-slate-500">Courier: {names.get(v.courier_vendor_id) ?? '—'}</div>}
                </td>
                <td>{kindLabel(v.kind)}</td>
                <td className="max-w-xs text-sm">{v.specialities ?? '—'}</td>
                <td>{[v.city, countryName(v.country)].filter(Boolean).join(', ')}</td>
                <td className="num">{v.lead_time_days == null ? '—' : `${v.lead_time_days} days`}</td>
                <td className="text-sm">{v.contact_name ?? ''}{v.phone && <div className="text-xs text-slate-500">{v.phone}</div>}</td>
                <td className="text-sm">{p ? `${p.n} file${p.n === 1 ? '' : 's'}` : '—'}{p?.expired ? <div className="text-xs text-red-600">{p.expired} expired</div> : null}</td>
                <td className="num">{lines.get(v.id) ?? 0}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!vendors?.length && <p className="p-3 text-sm text-slate-500">No suppliers match.</p>}
      </section>
      {isStaff(me) && (
        <section className="card space-y-2">
          <h2 className="font-medium">Add a supplier</h2>
          <NewSupplierForm couriers={couriers} />
        </section>
      )}
    </div>
  );
}
