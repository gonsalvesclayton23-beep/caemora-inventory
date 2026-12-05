import Link from 'next/link';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { kindLabel, SUPPLIER_COUNTRIES } from '@/lib/suppliers';
import { EditSupplier, NewSupplierForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Suppliers' };

/** SUP-12: the suppliers chosen on New purchase. Admins and the India team add them; only admins edit them or switch them off. */
export default async function SuppliersPage() {
  const me = await getProfile();
  const supabase = await createClient();
  const { data: vendors } = await supabase.from('vendors').select('*').order('active', { ascending: false }).order('name');
  const { data: used } = await supabase.from('purchase_lines').select('vendor_id').limit(20000);
  const lines = new Map<number, number>();
  for (const u of used ?? []) lines.set(u.vendor_id, (lines.get(u.vendor_id) ?? 0) + 1);
  const country = (c: string | null) => SUPPLIER_COUNTRIES.find((x) => x.key === c)?.label ?? c ?? '—';
  return (
    <div className="space-y-4">
      <Link href="/purchases" className="text-sm text-slate-500 hover:underline">← Purchases</Link>
      <header>
        <h1 className="text-2xl font-semibold">Suppliers</h1>
        <p className="text-sm text-slate-500">The suppliers you buy from, chosen on New purchase. A supplier is never deleted: switch it off and it stops appearing on New purchase, but its purchases keep it.</p>
      </header>
      {isStaff(me) && (
        <section className="card space-y-2">
          <h2 className="font-medium">Add a supplier</h2>
          <NewSupplierForm />
        </section>
      )}
      <section className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Supplier</th><th>Type</th><th>Country</th><th>Invoices in</th><th className="num">Purchase lines</th><th>Status</th></tr></thead>
          <tbody>{(vendors ?? []).map((v: any) => (
            <tr key={v.id} className="align-top">
              <td>
                <div className="font-medium">{v.name}</div>
                {v.aliases?.length > 0 && <div className="text-xs text-slate-500">Also: {v.aliases.join(', ')}</div>}
                {v.notes && <div className="text-xs text-slate-500">{v.notes}</div>}
                {isAdmin(me) && <EditSupplier id={v.id} active={v.active}
                  initial={{ name: v.name, kind: v.kind, country: v.country ?? '', default_currency: v.default_currency, aliases: (v.aliases ?? []).join(', '), notes: v.notes ?? '' }} />}
              </td>
              <td>{kindLabel(v.kind)}</td><td>{country(v.country)}</td><td>{v.default_currency === 'INR' ? '₹' : '£'}</td>
              <td className="num">{lines.get(v.id) ?? 0}</td>
              <td>{v.active ? 'Active' : <span className="text-slate-500">Switched off</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}
