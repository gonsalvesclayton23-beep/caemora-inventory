import Link from 'next/link';
import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, monthLabel } from '@/lib/format';
import { courierRatchet, fmtCur, perKgByMonth, ratchetSummary, type MonthRow } from '@/lib/supplier';
import { PerKgChart } from '@/components/PerKgChart';

import { SuppliersTabs } from '../SuppliersTabs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Supplier checks' };

const TABS = [{ key: 'kg', label: 'Courier per kg' }, { key: 'products', label: 'Courier by product' }, { key: 'invoices', label: 'Courier invoices' }] as const;
const PERIODS = [{ key: '6', label: '6 months' }, { key: '12', label: '12 months' }, { key: '24', label: '24 months' }] as const;
const back = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 10); };
const pctTone = (p: number | null) => (p == null ? '' : p >= 10 ? 'text-red-600 dark:text-red-400 font-semibold' : p <= -10 ? 'text-emerald-600' : '');

/** SUP-01..SUP-03: supplier checks, for admins and the super admin only (the database refuses anyone else). */
export default async function SupplierChecks({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await getProfile();
  if (!isAdmin(me)) return <div className="space-y-4"><SuppliersTabs active="checks" admin={false} /><p className="text-sm text-slate-500">Supplier checks are for admins only.</p></div>;
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab! : 'kg';
  const period = PERIODS.some((p) => p.key === sp.months) ? sp.months! : '12';
  const thisMonth = `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()).slice(0, 7)}-01`;
  const months = Array.from({ length: Number(period) }, (_, i) => back(thisMonth, Number(period) - 1 - i));
  const from = months[0];
  const supabase = await createClient();
  const [{ data: vendors }, { data: monthRows }] = await Promise.all([
    supabase.from('vendors').select('id, name').order('name'),
    supabase.from('v_supplier_product_months').select('*').gte('month', from).limit(20000),
  ]);
  // the supplier: Peace Enterprises to begin with (the Indian supplier these checks are for)
  const vendorId = Number(sp.vendor) || (vendors ?? []).find((v) => v.name === 'Peace Enterprises')?.id || 0;
  const rows = ((monthRows ?? []) as MonthRow[]).filter((r) => !vendorId || r.vendor_id === vendorId);
  const summary = ratchetSummary(rows);
  const qs = (patch: Record<string, string>) => `/suppliers/checks?${new URLSearchParams({ tab, months: period, vendor: String(vendorId), ...patch })}`;

  let boxes: any[] = [], invoices: any[] = [];
  if (tab === 'kg') {
    let q = supabase.from('v_supplier_boxes').select('*').gte('month', from).order('created_on', { ascending: false, nullsFirst: false }).limit(2000);
    if (vendorId) q = q.eq('vendor_id', vendorId);
    boxes = (await q).data ?? [];
  }
  if (tab === 'invoices') invoices = (await supabase.from('v_courier_invoice_check').select('*').gte('invoice_date', from).order('invoice_date', { ascending: false }).limit(500)).data ?? [];
  const series = perKgByMonth(boxes, months);
  const products = tab === 'products' ? courierRatchet(rows) : [];

  return (
    <div className="space-y-4">
      <SuppliersTabs active="checks" admin />
      <header>
        <h1 className="text-2xl font-semibold">Supplier checks</h1>
        <p className="text-sm text-slate-500">
          The courier is billed per box (up to 23 kg) and spread over the products in it. Spreading moves a product&apos;s courier up or down,
          but it can&apos;t change what a box costs <strong>per kg</strong>: only a real change in the courier&apos;s rate can. Admins only.
        </p>
      </header>

      <form action="/suppliers/checks" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value={tab} />
        <label><span className="label text-xs">Supplier</span>
          <select name="vendor" defaultValue={String(vendorId)} className="input w-64">{(vendors ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label><span className="label text-xs">Period</span>
          <select name="months" defaultValue={period} className="input w-36">{PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <button className="btn">Show</button>
      </form>

      {/* SUP-02: the totals for the period, per currency */}
      {summary.map((t) => (
        <section key={t.currency} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="card"><div className="text-sm text-slate-500">Courier paid</div><div className="text-2xl font-semibold tabular-nums">{fmtCur(t.courier, t.currency)}</div>
            <div className="text-xs text-slate-500">on {fmtCur(t.goods, t.currency)} of goods</div></div>
          <div className="card"><div className="text-sm text-slate-500">Courier as % of goods</div><div className="text-2xl font-semibold tabular-nums">{t.courier_pct ?? '—'}%</div></div>
          <div className="card"><div className="text-sm text-slate-500">Extra courier vs each product&apos;s first month</div>
            <div className={`text-2xl font-semibold tabular-nums ${t.extra_courier > 0 ? 'text-red-600 dark:text-red-400' : ''}`}>{fmtCur(t.extra_courier, t.currency)}</div>
            <div className="text-xs text-slate-500">price: {fmtCur(t.extra_price, t.currency)}</div></div>
          <div className="card"><div className="text-sm text-slate-500">Courier changes, month to month</div>
            <div className="text-2xl font-semibold tabular-nums">{t.ups} up · {t.downs} down</div>
            <div className="text-xs text-slate-500">price: {t.price_ups} up · {t.price_downs} down</div></div>
          <div className="card"><div className="text-sm text-slate-500">Products: courier up and stayed up</div>
            <div className="text-2xl font-semibold tabular-nums">{t.stayed_up} of {t.products}</div></div>
        </section>
      ))}

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Supplier checks">
        {TABS.map((t) => (
          <Link key={t.key} href={qs({ tab: t.key })} aria-current={tab === t.key ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 ${tab === t.key ? 'border-indigo-600 text-indigo-600' : 'border-slate-300 dark:border-slate-700'}`}>{t.label}</Link>
        ))}
      </nav>

      {tab === 'kg' && (
        <>
          <section className="card space-y-2">
            <h2 className="font-medium">Courier per kg, by month (median of the month&apos;s boxes)</h2>
            <PerKgChart series={series} />
          </section>
          <section className="card overflow-x-auto">
            <h2 className="mb-1 font-medium">Boxes</h2>
            <p className="mb-2 text-xs text-slate-500">Courier charged = units × courier per unit, for every product in the box. &quot;Usual&quot; is the supplier&apos;s median per kg over the 3 months before. A box with no weight uses 23 kg (assumed).</p>
            <table className="table">
              <thead><tr><th>Box</th><th>Sent</th><th className="num">Units</th><th className="num">Products</th><th className="num">Courier charged</th><th className="num">Weight</th>
                <th className="num">Per kg</th><th className="num">Usual per kg</th><th className="num">vs usual</th><th className="num">Courier % of goods</th></tr></thead>
              <tbody>{boxes.map((b) => (
                <tr key={`${b.shipment_id}${b.currency}`}>
                  <td><Link href={`/shipments/${b.shipment_id}`} className="hover:underline">{b.box_label}</Link><div className="text-xs text-slate-500">{b.vendor_name} · {b.company_code}</div></td>
                  <td className="whitespace-nowrap">{b.created_on ? dateLabel(b.created_on) : monthLabel(b.month)}</td>
                  <td className="num">{b.units}</td><td className="num">{b.products}</td>
                  <td className="num">{fmtCur(Number(b.courier), b.currency)}</td>
                  <td className="num">{Number(b.weight_used)} kg{b.weight_assumed && <div className="text-xs text-amber-600">assumed</div>}</td>
                  <td className="num font-semibold">{fmtCur(Number(b.courier_per_kg), b.currency, 2)}</td>
                  <td className="num">{b.usual_per_kg == null ? '—' : fmtCur(Number(b.usual_per_kg), b.currency, 2)}</td>
                  <td className={`num ${pctTone(b.vs_usual_pct == null ? null : Number(b.vs_usual_pct))}`}>{b.vs_usual_pct == null ? '—' : `${Number(b.vs_usual_pct) > 0 ? '+' : ''}${Number(b.vs_usual_pct)}%`}</td>
                  <td className="num">{b.courier_pct_goods == null ? '—' : `${Number(b.courier_pct_goods)}%`}</td>
                </tr>
              ))}{!boxes.length && <tr><td colSpan={10} className="py-6 text-center text-slate-500">No boxes in this period.</td></tr>}</tbody>
            </table>
          </section>
        </>
      )}

      {tab === 'products' && (
        <section className="card overflow-x-auto">
          <h2 className="mb-1 font-medium">Courier per unit, by product</h2>
          <p className="mb-2 text-xs text-slate-500">If the courier only moved because boxes were balanced, a product&apos;s courier would go up and down. Products whose courier went up and stayed up are first. Extra paid = units × (this month&apos;s courier − the first month&apos;s).</p>
          <table className="table">
            <thead><tr><th>Product</th><th className="num">Months</th><th className="num">Courier: first → latest</th><th className="num">Lowest</th><th className="num">Up / down</th>
              <th className="num">Extra courier paid</th><th className="num">Price: first → latest</th><th className="num">Extra price paid</th><th>Reasons given</th></tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.key} className="align-top">
                <td>
                  <details>
                    <summary className="cursor-pointer">{p.product_name}{p.cae_code && <span className="text-xs text-slate-500"> · {p.cae_code}</span>}
                      {p.stayed_up && <span className="ml-1 rounded bg-red-100 px-1.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-200">up and stayed up</span>}</summary>
                    <table className="mt-2 text-xs">
                      <thead><tr><th className="pr-3 text-left">Month</th><th className="pr-3 text-right">Units</th><th className="pr-3 text-right">Price</th><th className="pr-3 text-right">Courier</th><th className="text-left">Reason</th></tr></thead>
                      <tbody>{p.history.map((h) => (
                        <tr key={h.month}><td className="pr-3">{monthLabel(h.month)}</td><td className="pr-3 text-right">{h.units}</td>
                          <td className="pr-3 text-right">{fmtCur(h.price == null ? null : Number(h.price), p.currency, 2)}</td><td className="pr-3 text-right">{fmtCur(Number(h.courier), p.currency, 2)}</td>
                          <td>{h.reasons ?? ''}</td></tr>
                      ))}</tbody>
                    </table>
                  </details>
                </td>
                <td className="num">{p.months}</td>
                <td className="num whitespace-nowrap">{fmtCur(p.first_courier, p.currency, 2)} → {fmtCur(p.latest_courier, p.currency, 2)}</td>
                <td className="num">{fmtCur(p.lowest_courier, p.currency, 2)}</td>
                <td className="num">{p.ups} / {p.downs}</td>
                <td className={`num ${p.extra_courier > 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>{fmtCur(p.extra_courier, p.currency)}</td>
                <td className="num whitespace-nowrap">{fmtCur(p.first_price, p.currency, 2)} → {fmtCur(p.latest_price, p.currency, 2)}</td>
                <td className="num">{fmtCur(p.extra_price, p.currency)}</td>
                <td className="text-xs">{p.reasons.join(' · ') || '—'}</td>
              </tr>
            ))}{!products.length && <tr><td colSpan={9} className="py-6 text-center text-slate-500">No purchases in this period.</td></tr>}</tbody>
          </table>
        </section>
      )}

      {tab === 'invoices' && (
        <section className="card overflow-x-auto">
          <h2 className="mb-1 font-medium">Courier invoices: the bill against what was charged to you</h2>
          <p className="mb-2 text-xs text-slate-500">Charged = the courier per unit you were invoiced, over every box the bill covers (same currency). A positive difference means you were charged more than the courier billed.</p>
          <table className="table">
            <thead><tr><th>Invoice</th><th>Date</th><th>Courier</th><th className="num">Boxes</th><th className="num">Weight</th><th className="num">Bill</th><th className="num">Charged to you</th><th className="num">Difference</th></tr></thead>
            <tbody>{invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.storage_path ? <a href={`/shipments/courier-file/${i.id}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">{i.invoice_no}</a> : i.invoice_no}
                  <div className="text-xs text-slate-500">{i.vendor_name ?? ''}</div></td>
                <td className="whitespace-nowrap">{dateLabel(i.invoice_date)}</td><td>{i.courier ?? '—'}</td><td className="num">{i.boxes}</td>
                <td className="num">{i.weight_kg == null ? '—' : `${Number(i.weight_kg)} kg`}{i.weight_assumed && <div className="text-xs text-amber-600">some assumed</div>}</td>
                <td className="num">{fmtCur(Number(i.amount), i.currency, 2)}</td><td className="num">{fmtCur(Number(i.charged), i.currency, 2)}</td>
                <td className={`num ${pctTone(i.difference_pct == null ? null : Number(i.difference_pct))}`}>{fmtCur(Number(i.difference), i.currency, 2)}{i.difference_pct != null && <div className="text-xs">{Number(i.difference_pct) > 0 ? '+' : ''}{Number(i.difference_pct)}%</div>}</td>
              </tr>
            ))}{!invoices.length && <tr><td colSpan={8} className="py-6 text-center text-slate-500">No courier invoices uploaded in this period yet. They are uploaded on each box (Shipments → a box → Courier invoice).</td></tr>}</tbody>
          </table>
        </section>
      )}
    </div>
  );
}
