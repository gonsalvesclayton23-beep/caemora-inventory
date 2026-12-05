import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProfile, isAdmin, isStaff } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, type Currency } from '@/lib/format';
import { docTypeLabel, kindLabel, SUPPLIER_COUNTRIES, supplierInput } from '@/lib/suppliers';
import { EditSupplier } from '../forms';
import { DeleteDocument, DocumentForm } from './DocumentForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Supplier' };

/** SUP-13 AC4: one supplier: its details, paperwork, what you buy from it, and (for a courier) who uses it. */
export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getProfile();
  const supabase = await createClient();
  const { data: v } = await supabase.from('vendors').select('*').eq('id', Number(id)).maybeSingle();
  if (!v) notFound();
  const [{ data: docs }, { data: products }, { data: all }, { data: invoices }] = await Promise.all([
    supabase.from('v_supplier_documents').select('*').eq('vendor_id', v.id).order('uploaded_at', { ascending: false }),
    supabase.from('v_supplier_products').select('*').eq('vendor_id', v.id).order('last_date', { ascending: false }),
    supabase.from('vendors').select('id, name, kind, courier_vendor_id, active').order('name'),
    v.kind === 'courier'
      ? supabase.from('v_courier_invoices').select('id, invoice_no, invoice_date, amount, currency, vendor_name, courier').ilike('courier', `%${v.name.split(' ')[0]}%`).order('invoice_date', { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const couriers = (all ?? []).filter((x: any) => x.kind === 'courier' && x.active).map((x: any) => ({ id: x.id, name: x.name }));
  const courier = (all ?? []).find((x: any) => x.id === v.courier_vendor_id);
  const usedBy = (all ?? []).filter((x: any) => x.courier_vendor_id === v.id);
  const country = SUPPLIER_COUNTRIES.find((x) => x.key === v.country)?.label ?? v.country;
  const spend = new Map<string, number>();
  for (const p of products ?? []) spend.set(p.currency, (spend.get(p.currency) ?? 0) + Number(p.spend ?? 0));
  const units = (products ?? []).reduce((t: number, p: any) => t + (p.units ?? 0), 0);

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) =>
    children ? <div className="grid grid-cols-3 gap-2 py-1 text-sm"><dt className="text-slate-500">{label}</dt><dd className="col-span-2 whitespace-pre-line">{children}</dd></div> : null;

  return (
    <div className="space-y-4">
      <Link href="/suppliers" className="text-sm text-slate-500 hover:underline">← Suppliers</Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{v.name} <span className="ml-1 font-mono text-base text-slate-500">{v.code}</span></h1>
          <p className="text-sm text-slate-500">{kindLabel(v.kind)} · {[v.city, country].filter(Boolean).join(', ') || '—'} · invoices in {v.default_currency === 'INR' ? '₹' : '£'}
            {!v.active && <span className="ml-2 text-red-600">Switched off</span>}</p>
        </div>
        {/* SUP-13 AC5: start a purchase with this supplier already chosen */}
        <div className="flex flex-wrap gap-2">
          {isStaff(me) && v.active && v.kind !== 'courier' && <Link href={`/purchases/new?vendor=${v.id}`} className="btn">+ New purchase from {v.name}</Link>}
          {/* PAY-02: pay this supplier against its invoices */}
          {isAdmin(me) && v.kind !== 'courier' && <Link href={`/reconciliation/pay?vendor=${v.id}`} className="btn-ghost border border-slate-300 dark:border-slate-700">Pay {v.name}</Link>}
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2 font-medium">Details</h2>
          <dl className="divide-y divide-slate-100 dark:divide-slate-800">
            <Row label="Specialises in">{v.specialities}</Row>
            <Row label="Lead time">{v.lead_time_days == null ? null : `${v.lead_time_days} days`}</Row>
            <Row label="Payment terms">{v.payment_terms}</Row>
            <Row label="Minimum order">{v.min_order}</Row>
            <Row label="Courier they use">{courier && <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/suppliers/${courier.id}`}>{courier.name}</Link>}</Row>
            <Row label="Contact">{v.contact_name}</Row>
            <Row label="Phone">{v.phone}</Row>
            <Row label="Email">{v.email && <a className="text-indigo-600 hover:underline dark:text-indigo-400" href={`mailto:${v.email}`}>{v.email}</a>}</Row>
            <Row label="Website">{v.website}</Row>
            <Row label="Address">{[v.address, v.city, v.postcode].filter(Boolean).join(', ')}</Row>
            <Row label="GST / VAT number">{v.tax_no}</Row>
            <Row label="Company number">{v.company_no}</Row>
            <Row label="Other names">{v.aliases?.length ? v.aliases.join(', ') : null}</Row>
            <Row label="Notes">{v.notes}</Row>
          </dl>
          {isAdmin(me) && <EditSupplier id={v.id} active={v.active} couriers={couriers} initial={supplierInput(v)} />}
          {!isAdmin(me) && <p className="mt-2 text-xs text-slate-500">Only an admin can change a supplier&apos;s details.</p>}
        </section>

        <section className="card space-y-3">
          <h2 className="font-medium">Paperwork</h2>
          {docs?.length ? (
            <table className="table">
              <thead><tr><th>Document</th><th>Kind</th><th>Valid until</th><th>Added</th><th /></tr></thead>
              <tbody>{docs.map((d: any) => (
                <tr key={d.id}>
                  <td><a className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/suppliers/file/${d.id}`} target="_blank" rel="noreferrer">{d.title}</a>
                    {d.notes && <div className="text-xs text-slate-500">{d.notes}</div>}</td>
                  <td className="text-sm">{docTypeLabel(d.doc_type)}</td>
                  <td className="text-sm">{d.valid_until ? dateLabel(d.valid_until) : '—'}
                    {d.expiry === 'expired' && <span className="ml-1 rounded bg-red-100 px-1 text-xs text-red-700 dark:bg-red-900/40 dark:text-red-300">Expired</span>}
                    {d.expiry === 'expiring' && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">Expires soon</span>}</td>
                  <td className="text-xs text-slate-500">{dateLabel(d.uploaded_at)}{d.uploaded_by_name && ` · ${d.uploaded_by_name}`}</td>
                  <td>{isAdmin(me) && <DeleteDocument id={d.id} />}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-slate-500">No paperwork yet.</p>}
          {isStaff(me) && <DocumentForm vendorId={v.id} />}
        </section>
      </div>

      {v.kind === 'courier' && (
        <section className="card space-y-2">
          <h2 className="font-medium">Used by</h2>
          {usedBy.length ? <p className="text-sm">{usedBy.map((x: any, i: number) => <span key={x.id}>{i > 0 && ', '}<Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/suppliers/${x.id}`}>{x.name}</Link></span>)}</p>
            : <p className="text-sm text-slate-500">No supplier has this courier set yet (set it on the supplier&apos;s details).</p>}
          {invoices && invoices.length > 0 && (
            <table className="table">
              <thead><tr><th>Courier invoice</th><th>Date</th><th>Supplier</th><th className="num">Amount</th></tr></thead>
              <tbody>{invoices.map((ci: any) => (
                <tr key={ci.id}><td><a className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/shipments/courier-file/${ci.id}`} target="_blank" rel="noreferrer">{ci.invoice_no}</a></td>
                  <td>{dateLabel(ci.invoice_date)}</td><td>{ci.vendor_name ?? '—'}</td><td className="num">{money(ci.amount, ci.currency as Currency)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </section>
      )}

      {/* SUP-13 AC4: what you buy from this supplier */}
      {v.kind !== 'courier' && (
        <section className="card overflow-x-auto">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-medium">What you buy from {v.name}</h2>
            <p className="text-sm text-slate-500">{(products ?? []).length} products · {units.toLocaleString('en-GB')} units · {[...spend].map(([c, t]) => money(t, c as Currency)).join(' + ') || '—'} in all (goods and courier)</p>
          </div>
          {products?.length ? (
            <table className="table">
              <thead><tr><th>Product</th><th className="num">Lines</th><th className="num">Units</th><th>First bought</th><th>Last bought</th><th className="num">Last price</th><th className="num">Last courier / unit</th><th className="num">Spend</th></tr></thead>
              <tbody>{products.map((p: any) => (
                <tr key={`${p.product_id}-${p.currency}`}>
                  <td>{p.product_name}</td><td className="num">{p.lines}</td><td className="num">{p.units?.toLocaleString('en-GB')}</td>
                  <td>{dateLabel(p.first_date)}</td><td>{dateLabel(p.last_date)}</td>
                  <td className="num">{money(p.last_price, p.currency)}</td><td className="num">{money(p.last_courier, p.currency)}</td><td className="num">{money(p.spend, p.currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-slate-500">Nothing bought from this supplier yet.</p>}
          {isAdmin(me) && products?.length ? <p className="mt-2 text-xs text-slate-500">Price and courier changes over time: <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href="/suppliers/checks?tab=products">Supplier checks</Link>.</p> : null}
        </section>
      )}
    </div>
  );
}
