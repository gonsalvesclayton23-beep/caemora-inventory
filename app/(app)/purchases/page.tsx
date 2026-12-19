import { paidHow } from '@/lib/paymentChange';
import Link from 'next/link';
import { payTone } from '@/lib/payTone';
import { Filters } from '@/components/Filters';
import { referenceData } from '@/lib/data';
import { invoiceFilesFor, invoiceKey, queryLines } from '@/lib/queries';
import { PURCHASES_ALL_MONTHS_LIMIT, PURCHASES_ONE_MONTH_LIMIT } from '@/lib/limits';
import { createClient } from '@/lib/supabase/server';
import { money, monthLabel } from '@/lib/format';
import { boxTone, groupByShipment, type GroupItem, type GroupShipment } from '@/lib/purchase-groups';
import { DESTINATIONS } from '@/lib/cases';
import { canViewMoney, getProfile, isStaff } from '@/lib/auth';
import { listingCodes } from '@/lib/purchaseEntry';
import { ChangeSupplier } from './ChangeSupplier';
import { SpendStrip } from '@/components/SpendStrip';
import { monthSpend } from '@/lib/spend';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Purchases' };

type SP = Record<string, string | undefined>;

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { companies, periods, vendors } = await referenceData();
  const month = sp.month ?? (sp.q || sp.missing ? undefined : periods[0]?.month);
  // NFR-09: "All months" opens every line, not just the first few hundred
  const limit = month ? PURCHASES_ONE_MONTH_LIMIT : PURCHASES_ALL_MONTHS_LIMIT;
  const { data: lines, error } = await queryLines({ ...sp, month }, limit);
  // PUR-06 AC4: lines split across boxes, or partly boxed
  const supabase = await createClient();
  const ids = (lines ?? []).map((l) => l.id);
  // INV-F1: each line's invoice file, opened from here (there is no separate Invoices tab)
  const files = await invoiceFilesFor((lines ?? []) as any[]);
  const boxSummary = new Map<number, { summary: string; box_count: number; boxed_qty: number }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await supabase.from('v_line_boxes').select('purchase_line_id, summary, box_count, boxed_qty').in('purchase_line_id', ids.slice(i, i + 300));
    for (const b of data ?? []) boxSummary.set(b.purchase_line_id, b);
  }

  // PUR-12 AC1: each line's SKU (the view has its FNSKU and ASIN)
  const skuOf = new Map<number, string | null>();
  const listingIds = [...new Set((lines ?? []).map((l: any) => l.listing_id).filter(Boolean))] as number[];
  for (let i = 0; i < listingIds.length; i += 300) {
    const { data } = await supabase.from('listings').select('id, sku').in('id', listingIds.slice(i, i + 300));
    for (const x of data ?? []) skuOf.set(x.id, x.sku);
  }
  const codesOf = (l: any) => listingCodes(l.listing_id ? { fnsku: l.fnsku, asin: l.asin, sku: skuOf.get(l.listing_id) ?? null } : null);

  // PUR-07: group by shipment (unless the plain list is asked for)
  const grouped = sp.view !== 'list';
  const items: GroupItem[] = [];
  const shipments: GroupShipment[] = [];
  const otherMonths = new Map<number, { month: string; lines: number }[]>();
  if (grouped && ids.length) {
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await supabase.from('shipment_items').select('shipment_id, purchase_line_id, qty, short_qty').in('purchase_line_id', ids.slice(i, i + 300));
      items.push(...((data ?? []) as GroupItem[]));
    }
    const shipIds = [...new Set([...items.map((i) => i.shipment_id), ...(lines ?? []).map((l) => l.shipment_id).filter(Boolean)])] as number[];
    const names = new Map(companies.map((c) => [c.code, c.name]));
    for (let i = 0; i < shipIds.length; i += 300) {
      const { data } = await supabase.from('shipments').select('id, box_no, amazon_shipment_id, tracking_no, company_code, status, destination, created_on').in('id', shipIds.slice(i, i + 300));
      shipments.push(...(data ?? []).map((x: any) => ({ ...x, company_name: names.get(x.company_code) ?? x.company_code })));
    }
    // a shipment's lines from other months are counted on its header, not mixed into this month
    if (month && shipIds.length) {
      const shown = new Set(ids);
      const others: { shipment_id: number; purchase_line_id: number }[] = [];
      for (let i = 0; i < shipIds.length; i += 300) {
        const { data } = await supabase.from('shipment_items').select('shipment_id, purchase_line_id').in('shipment_id', shipIds.slice(i, i + 300));
        others.push(...(data ?? []).filter((x: any) => !shown.has(x.purchase_line_id)));
      }
      const otherIds = [...new Set(others.map((o) => o.purchase_line_id))];
      const monthOf = new Map<number, string>();
      for (let i = 0; i < otherIds.length; i += 300) {
        const { data } = await supabase.from('purchase_lines').select('id, period_month').in('id', otherIds.slice(i, i + 300));
        for (const x of data ?? []) monthOf.set(x.id, x.period_month);
      }
      for (const o of others) {
        const m = monthOf.get(o.purchase_line_id);
        if (!m || m === month) continue;
        const list = otherMonths.get(o.shipment_id) ?? otherMonths.set(o.shipment_id, []).get(o.shipment_id)!;
        const hit = list.find((x) => x.month === m);
        if (hit) hit.lines++; else list.push({ month: m, lines: 1 });
      }
    }
  }
  const groups = grouped ? groupByShipment((lines ?? []) as any[], items, shipments, otherMonths) : [];

  // PAY-05 AC3: each box's payment status (goods + courier, all its suppliers), for those who see money
  const boxPay = new Map<number, { paid: number; left: number; status: string; currency: string | null }>();
  const paidHowOf = new Map<number, string[]>();
  if (grouped && shipments.length && canViewMoney(await getProfile())) {
    const sids = shipments.map((x) => x.id);
    for (let i = 0; i < sids.length; i += 300) {
      const { data } = await supabase.from('v_box_payments').select('shipment_id, paid, left_to_pay, currency').in('shipment_id', sids.slice(i, i + 300));
      for (const b of data ?? []) {
        const o = boxPay.get(b.shipment_id) ?? { paid: 0, left: 0, status: 'unpaid', currency: b.currency };
        if (o.currency !== b.currency) o.currency = null;   // more than one currency: no single amount
        o.paid += Number(b.paid); o.left += Number(b.left_to_pay);
        o.status = o.left <= 0.005 ? 'paid' : o.paid > 0 ? 'part' : 'unpaid';
        boxPay.set(b.shipment_id, o);
      }
      // PAY-11 AC3: how each box was paid (method and reference beside "Paid")
      const { data: how } = await supabase.from('v_box_payment_details').select('shipment_id, payment_id, method, reference, paid_on')
        .in('shipment_id', sids.slice(i, i + 300)).order('paid_on');
      for (const d of how ?? []) paidHowOf.set(d.shipment_id, [...(paidHowOf.get(d.shipment_id) ?? []), paidHow(d as any)]);
    }
  }

  // PAY-01 AC1: Paid / Part paid / Unpaid on each invoice, for those who see money (v_supplier_invoices shows them nothing otherwise)
  const me = await getProfile();
  const suppliers = vendors.filter((v) => v.kind !== 'courier');
  const pay = new Map<string, string>();
  const payKey = (l: any) => `${l.vendor_id}|${l.company_code}|${l.currency}|${l.invoice_no?.trim() || `month:${l.period_month}`}`;
  if (canViewMoney(me) && lines?.length) {
    const keys = [...new Set((lines ?? []).map((l: any) => l.invoice_no?.trim()).filter(Boolean))] as string[];
    for (let i = 0; i < keys.length; i += 300) {
      const { data } = await supabase.from('v_supplier_invoices').select('vendor_id, company_code, currency, invoice_key, pay_status, before_linking').in('invoice_key', keys.slice(i, i + 300));
      for (const x of data ?? []) if (!x.before_linking || x.pay_status !== 'unpaid') pay.set(payKey({ ...x, invoice_no: x.invoice_key }), x.pay_status);
    }
  }

  // PUR-20: the month's spend at a glance (goods + courier, ₹ and £ apart): bought, paid and left; follows the month, company and supplier chosen
  let spend: ReturnType<typeof monthSpend> | null = null;
  if (month && canViewMoney(me)) {
    let q = supabase.from('v_payable_portions').select('currency, value, paid, left_to_pay').eq('period_month', month);
    if (sp.company) q = q.eq('company_code', sp.company);
    if (sp.vendor) q = q.eq('vendor_id', Number(sp.vendor));
    const { data: portions } = await q.limit(5000);
    spend = monthSpend((portions ?? []) as any[]);
  }
  const companyName = companies.find((c) => c.code === sp.company)?.name;
  const vendorName = vendors.find((v) => String(v.id) === sp.vendor)?.name;

  const totals = new Map<string, number>();
  for (const l of lines ?? []) totals.set(l.currency, (totals.get(l.currency) ?? 0) + Number(l.line_total));
  const exportQs = new URLSearchParams(Object.entries({ ...sp, month }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Purchases</h1>
        <div className="flex gap-2">
          <Link className="btn-ghost border border-slate-300 dark:border-slate-700" href="/suppliers">Suppliers</Link>
          <a className="btn-ghost border border-slate-300 dark:border-slate-700" href={`/purchases/export?${exportQs}`}>Export CSV</a>
          <Link className="btn" href="/purchases/new">+ New purchase</Link>
        </div>
      </div>
      {sp.saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Saved {sp.saved} line{sp.saved === '1' ? '' : 's'}.</p>}
      {sp.missing && <p className="text-sm text-amber-700">Showing lines without an invoice {sp.missing === 'date' ? 'date' : 'number'}. Open a line to add it. <a className="underline" href="/purchases">Clear</a></p>}
      {spend && month && <SpendStrip spend={spend} title={`${monthLabel(month)}${companyName ? ` · ${companyName}` : ''}${vendorName ? ` · ${vendorName}` : ''}`}
        note="Goods and courier bought this month (by box, as on Reconciliation); ₹ and £ are kept apart. Choose another month below and it changes with it." />}
      <Filters periods={periods} companies={companies} values={{ ...sp, month }} search extra={<>{sp.missing && <input type="hidden" name="missing" value={sp.missing} />}{sp.view === 'list' && <input type="hidden" name="view" value="list" />}</>} />
      {error && <p className="text-red-600">{error.message}</p>}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Show:</span>
        <Link href={`/purchases?${new URLSearchParams(Object.entries({ ...sp, month, view: undefined }).filter(([, v]) => v) as [string, string][])}`}
          className={`rounded-full border px-3 py-1 ${grouped ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-slate-300 dark:border-slate-700'}`}>By shipment</Link>
        <Link href={`/purchases?${new URLSearchParams(Object.entries({ ...sp, month, view: 'list' }).filter(([, v]) => v) as [string, string][])}`}
          className={`rounded-full border px-3 py-1 ${!grouped ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-slate-300 dark:border-slate-700'}`}>Plain list</Link>
      </div>

      <p className="text-sm text-slate-500">
        {grouped && `${groups.filter((g) => g.shipment).length} shipments · `}{lines?.length ?? 0} lines{lines?.length === limit ? ` (first ${limit.toLocaleString('en-GB')}: narrow the filters)` : ''} · {[...totals.entries()].map(([c, t]) => money(t, c as 'INR')).join(' + ')}
      </p>

      {grouped && (
        <div className="space-y-3">
          {/* UI-07: each box is a shaded band with a coloured edge, alternating, so one box is easy to tell from the next */}
          {groups.map((g, gi) => { const tone = boxTone(gi, !!g.shipment); return (
            <details key={g.shipment?.id ?? 'none'} open className={`card overflow-hidden border-l-4 p-0 ${tone.edge}`}>
              <summary className={`flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 ${tone.header}`}>
                <span>
                  <span className="font-semibold">{g.title}</span>
                  {g.shipment && (
                    <span className="ml-2 text-sm text-slate-500">
                      {[g.shipment.company_name, g.shipment.destination ? DESTINATIONS[g.shipment.destination as keyof typeof DESTINATIONS] : null,
                        g.shipment.status?.replace('_', ' '), g.shipment.tracking_no && g.shipment.amazon_shipment_id ? `tracking ${g.shipment.tracking_no}` : null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {/* PUR-11: who the box's products were bought from */}
                  {g.suppliers.length > 0 && <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-300">Supplier{g.suppliers.length > 1 ? 's' : ''}: <b className="font-semibold text-slate-900 dark:text-slate-100">{g.suppliers.join(', ')}</b></span>}
                </span>
                <span className="text-sm tabular-nums">
                  {g.products} product{g.products === 1 ? '' : 's'} · {g.units.toLocaleString('en-GB')} units · {Object.entries(g.totals).map(([c, t]) => money(t, c as 'INR')).join(' + ')}
                  {g.received && <span className={`ml-2 ${g.received.includes('short') ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>{g.received}</span>}
                  {g.shipment && boxPay.has(g.shipment.id) && <BoxPayChip p={boxPay.get(g.shipment.id)!} how={paidHowOf.get(g.shipment.id)} />}
                </span>
              </summary>
              <div className="border-t border-slate-100 px-4 pb-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-slate-500">
                  <span>{g.otherMonths ?? ''}</span>
                  <span className="flex flex-wrap items-center gap-3">
                    {/* PUR-12 AC2: the supplier can be changed after saving */}
                    {isStaff(me) && <ChangeSupplier lineIds={[...new Set(g.rows.map((r) => r.line.id))]} vendors={suppliers} current={g.rows[0]?.line.vendor_id ?? null} />}
                    {g.shipment && <Link href={`/shipments/${g.shipment.id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">Open shipment →</Link>}
                  </span>
                </div>
                {/* phone: one card per product */}
                <ul className="space-y-2 md:hidden">
                  {g.rows.map((r) => (
                    <li key={r.line.id}><Link href={`/purchases/${r.line.id}`} className="block rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                      <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{r.line.product_name}</span><span className="tabular-nums">{money(r.value, r.line.currency)}</span></div>
                      <div className="mt-1 text-xs text-slate-500">{r.line.company_code} · {r.units}{r.units < r.partOf ? ` of ${r.partOf}` : ''} × {money(r.line.unit_price, r.line.currency)} + {money(r.line.courier_per_unit, r.line.currency)} · {r.line.invoice_no ?? 'no invoice'} · {monthLabel(r.line.period_month)}</div>
                      <div className="text-xs tabular-nums text-slate-500">Goods {money(r.units * Number(r.line.unit_price ?? 0), r.line.currency)} · Courier {money(r.units * Number(r.line.courier_per_unit ?? 0), r.line.currency)}</div>
                      <div className="mt-1 flex justify-between gap-2 text-xs"><span><Codes c={codesOf(r.line)} inline /> · {r.line.vendor_name ?? 'no supplier'}</span>
                        {/* PUR-25 AC1: open the line to correct it (e.g. the quantity) */}
                        <span className="shrink-0 font-medium text-indigo-600 dark:text-indigo-400">✎ Edit</span></div>
                    </Link></li>
                  ))}
                </ul>
                <div className="hidden overflow-x-auto md:block">
                <table className="table">
                  <thead><tr>
                    <th>Month</th><th>Co.</th><th>Product</th><th>FNSKU</th><th>ASIN</th><th>SKU</th><th>Supplier</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Courier</th>
                    <th className="num">Goods</th><th className="num">Courier total</th><th className="num">Total</th><th>Invoice</th><th className="num">Rcvd</th><th><span className="sr-only">Edit</span></th>
                  </tr></thead>
                  <tbody>
                    {g.rows.map((r) => (
                      <tr key={r.line.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="whitespace-nowrap">{monthLabel(r.line.period_month)}</td>
                        <td>{r.line.company_code}</td>
                        <td><Link href={`/purchases/${r.line.id}`} className="hover:underline">{r.line.product_name}</Link></td>
                        <Codes c={codesOf(r.line)} />
                        <td className="whitespace-nowrap text-xs">{r.line.vendor_name ?? '—'}</td>
                        <td className="num">{r.units}{r.units < r.partOf && <div className="text-xs text-slate-500">of {r.partOf}</div>}</td>
                        <td className="num">{money(r.line.unit_price, r.line.currency)}</td>
                        <td className="num">{money(r.line.courier_per_unit, r.line.currency)}</td>
                        {/* PUR-08 AC1: what the goods cost and what the courier cost for this product in the box, then the total */}
                        <td className="num">{money(r.units * Number(r.line.unit_price ?? 0), r.line.currency)}</td>
                        <td className="num">{money(r.units * Number(r.line.courier_per_unit ?? 0), r.line.currency)}</td>
                        <td className="num font-medium">{money(r.value, r.line.currency)}</td>
                        <td><InvoiceCell line={r.line} files={files} pay={pay.get(payKey(r.line))} /></td>
                        <td className={`num ${g.shipment && r.received < r.units ? 'text-amber-600' : ''}`}>{g.shipment ? r.received : '—'}</td>
                        {/* PUR-25 AC1 */}
                        <td><Link href={`/purchases/${r.line.id}`} className="whitespace-nowrap text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">✎ Edit</Link></td>
                      </tr>
                    ))}
                  </tbody>
                  {/* PUR-07 AC7: what this shipment cost, per currency */}
                  <tfoot>
                    {g.footer.map((f, i) => (
                      <tr key={f.currency} className="font-medium">
                        <td colSpan={7}>{i === 0 ? `Total (${g.products} product${g.products === 1 ? '' : 's'})` : ''}</td>
                        <td className="num">{i === 0 ? g.units.toLocaleString('en-GB') : ''}</td>
                        <td colSpan={2}></td>
                        <td className="num" title="Goods: price × units">{money(f.goods, f.currency as 'INR')}{i === 0 && <div className="text-xs font-normal text-slate-500">goods</div>}</td>
                        <td className="num" title="Courier paid: courier × units">{money(f.courier, f.currency as 'INR')}{i === 0 && <div className="text-xs font-normal text-slate-500">courier paid</div>}</td>
                        <td className="num">{money(f.total, f.currency as 'INR')}</td>
                        <td colSpan={2}></td>
                      </tr>
                    ))}
                  </tfoot>
                </table>
                </div>
                {/* phone: the same totals */}
                <div className="mt-2 rounded-lg bg-slate-50 p-3 text-sm md:hidden dark:bg-slate-800/50">
                  <div className="font-medium">Total: {g.units.toLocaleString('en-GB')} units</div>
                  {g.footer.map((f) => (
                    <div key={f.currency} className="tabular-nums">Goods {money(f.goods, f.currency as 'INR')} · Courier {money(f.courier, f.currency as 'INR')} · <span className="font-medium">Total {money(f.total, f.currency as 'INR')}</span></div>
                  ))}
                </div>
              </div>
            </details>
          ); })}
          {!groups.length && <p className="card text-sm text-slate-500">No purchases match these filters.</p>}
        </div>
      )}

      {/* plain list. phone: cards */}
      {!grouped && <>
      <ul className="space-y-2 md:hidden">
        {(lines ?? []).map((l) => (
          <li key={l.id}><Link href={`/purchases/${l.id}`} className="card block">
            <div className="flex justify-between gap-2 text-sm"><span className="font-medium">{l.product_name}</span><span className="tabular-nums">{money(l.line_total, l.currency)}</span></div>
            <div className="mt-1 text-xs text-slate-500">{l.company_code} · {l.qty} × {money(l.unit_price, l.currency)} + {money(l.courier_per_unit, l.currency)} · {l.invoice_no ?? 'no invoice'} · {monthLabel(l.period_month)}</div>
            <div className="mt-1 flex justify-between gap-2 text-xs"><span><Codes c={codesOf(l)} inline /> · {l.vendor_name ?? 'no supplier'}</span>
              <span className="shrink-0 font-medium text-indigo-600 dark:text-indigo-400">✎ Edit</span></div>
          </Link></li>
        ))}
      </ul>

      {/* desktop: table */}
      <div className="card hidden overflow-x-auto md:block">
        <table className="table">
          <thead><tr>
            <th>Month</th><th>Co.</th><th>Product</th><th>FNSKU</th><th>ASIN</th><th>SKU</th><th>Supplier</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Courier</th>
            <th className="num">Total</th><th>Invoice</th><th>Shipment</th><th className="num">Rcvd</th><th><span className="sr-only">Edit</span></th>
          </tr></thead>
          <tbody>
            {(lines ?? []).map((l) => (
              <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="whitespace-nowrap">{monthLabel(l.period_month)}</td>
                <td>{l.company_code}</td>
                <td><Link href={`/purchases/${l.id}`} className="hover:underline">{l.product_name}</Link></td>
                <Codes c={codesOf(l)} />
                <td className="whitespace-nowrap text-xs">{l.vendor_name ?? '—'}</td>
                <td className="num">{l.qty}</td>
                <td className="num">{money(l.unit_price, l.currency)}</td>
                <td className="num">{money(l.courier_per_unit, l.currency)}</td>
                <td className="num">{money(l.line_total, l.currency)}</td>
                <td><InvoiceCell line={l} files={files} pay={pay.get(payKey(l))} /></td>
                <td className="text-xs">{l.amazon_shipment_id ?? l.tracking_no ?? ''}<div className="text-slate-500">{l.shipment_status?.replace('_', ' ')}</div>
                  {(() => { const b = boxSummary.get(l.id); return b && (b.box_count > 1 || b.boxed_qty < l.qty) ? <div className="text-slate-600 dark:text-slate-300">{b.summary}</div> : null; })()}
                </td>
                <td className={`num ${l.received_qty < l.qty ? 'text-amber-600' : ''}`}>{l.received_qty}</td>
                <td><Link href={`/purchases/${l.id}`} className="whitespace-nowrap text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">✎ Edit</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}
    </div>
  );
}

/** INV-F1: the invoice number with a link to its file, or a warning when no file is attached. */
function InvoiceCell({ line, files, pay }: { line: any; files: Map<string, { id: number; file_name: string }[]>; pay?: string }) {
  if (!line.invoice_no) return <span className="text-amber-600">—</span>;
  const k = invoiceKey(line);
  const f = k ? files.get(k) : undefined;
  return (
    <span className="whitespace-nowrap">
      {line.invoice_no}{' '}
      {f?.length
        ? f.map((x) => <a key={x.id} href={`/invoices/file/${x.id}`} target="_blank" rel="noreferrer" title={x.file_name} className="text-indigo-600 hover:underline dark:text-indigo-400">📎</a>)
        : <span className="text-xs text-amber-600">no file</span>}
      {pay && <span className={`ml-1 rounded px-1 text-xs ${pay === 'paid' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' : pay === 'part' ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
        {pay === 'paid' ? 'Paid' : pay === 'part' ? 'Part paid' : 'Unpaid'}</span>}
    </span>
  );
}

/** PAY-05 AC3: Paid / Part paid / Unpaid on a box. PAY-08: a part-paid box shows what was paid (green) and what is left (red). */
function BoxPayChip({ p, how }: { p: { status: string; paid: number; left: number; currency: string | null }; how?: string[] }) {
  const s = p.status;
  const c = s === 'paid' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : s === 'part' ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  return (
    <span className="ml-2 whitespace-nowrap text-xs">
      <span className={`rounded px-1.5 py-0.5 ${c}`}>{s === 'paid' ? 'Paid' : s === 'part' ? 'Part paid' : 'Unpaid'}</span>
      {s === 'part' && p.currency && <>
        {' '}<span className={payTone('paid', p.paid)}>{money(p.paid, p.currency as any)} paid</span>
        {' · '}<span className={payTone('left', p.left)}>{money(p.left, p.currency as any)} left</span>
      </>}
      {how?.map((h) => <span key={h} className="ml-2 text-emerald-700 dark:text-emerald-400">{h}</span>)}
    </span>
  );
}

/** PUR-12 AC1: a product's FNSKU, ASIN and SKU for the line's company; a missing one is highlighted. */
function Codes({ c, inline }: { c: ReturnType<typeof listingCodes>; inline?: boolean }) {
  const cell = (label: string, v: string | null) => v
    ? <span className="tabular-nums">{v}</span>
    : <span className="rounded bg-amber-100 px-1 font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">No {label}</span>;
  if (inline) return <span className="inline-flex flex-wrap gap-1">{cell('FNSKU', c.fnsku)}{cell('ASIN', c.asin)}{cell('SKU', c.sku)}</span>;
  return <>
    <td className="whitespace-nowrap text-xs">{cell('FNSKU', c.fnsku)}</td>
    <td className="whitespace-nowrap text-xs">{cell('ASIN', c.asin)}</td>
    <td className="whitespace-nowrap text-xs">{cell('SKU', c.sku)}</td>
  </>;
}
