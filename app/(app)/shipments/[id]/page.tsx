import { paidShare, type BoxPaymentDetail } from '@/lib/paymentChange';
import { after } from 'next/server';
import { adminClient, syncTracking } from '@/lib/tracking-sync';
import { syncAmazon } from '@/lib/amazon-sync';
import Link from 'next/link';
import { payTone } from '@/lib/payTone';
import { notFound } from 'next/navigation';
import { canViewMoney, getProfile, isAdmin, isStaff, isSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dateLabel, money, monthLabel } from '@/lib/format';
import ReceiveForm from './ReceiveForm';
import { CourierInvoiceForm } from './CourierInvoiceForm';
import { DeleteBox } from './DeleteBox';
import { fmtCur } from '@/lib/supplier';
import { boxBreakdown } from '@/lib/boxflow';
import { TrackingCard } from '@/components/Tracking';
import { AmazonCard } from '@/components/AmazonStatus';
import { amazonBoxView } from '@/lib/amazon';
import { kindLabel, SUPPLIER_COUNTRIES } from '@/lib/suppliers';

export const dynamic = 'force-dynamic';

export default async function ShipmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; saved?: string }> }) {
  const { id } = await params;
  const { created, saved } = await searchParams;
  // SHP-15: boxes on their way not checked for 4 hours are refreshed in the background (the scheduled job only runs daily)
  after(() => syncTracking(adminClient(), 'due').then(() => undefined));
  after(() => syncAmazon(adminClient(), 'due').then(() => undefined));   // SHP-06 AC1: boxes not checked for an hour
  const me = await getProfile();
  const supabase = await createClient();
  const [{ data: s }, { data: lines }] = await Promise.all([
    supabase.from('shipments').select('*').eq('id', Number(id)).maybeSingle(),
    // PUR-06 AC2: the box's contents, each with its units, invoice number and company
    supabase.from('v_shipment_contents').select('id, purchase_line_id, product_name, invoice_no, company_code, qty, line_qty, defective_qty, short_qty, received_qty')
      .eq('shipment_id', Number(id)).order('invoice_no').order('id'),
  ]);
  if (!s) notFound();
  const { data: lossRows } = s.status === 'lost' ? await supabase.from('losses').select('qty').eq('shipment_id', s.id) : { data: [] };
  const lostUnits = (lossRows ?? []).reduce((t: number, l: any) => t + Number(l.qty), 0);
  // receipt remarks live on the purchase line (as before)
  const lineIds = (lines ?? []).map((l) => l.purchase_line_id);
  const { data: remarks } = lineIds.length
    ? await supabase.from('purchase_lines').select('id, remarks, vendor_id').in('id', lineIds)
    : { data: [] };
  // SHP-14: who the box's products were bought from, with their details from the supplier catalogue
  // SHP-15: the carrier's live status for the box's tracking number
  const { data: tracking } = s.tracking_no ? await supabase.from('shipment_tracking').select('*').eq('shipment_id', s.id).maybeSingle() : { data: null };
  // SHP-06: what Amazon Seller Central says about the box's FBA shipment (and whether that account last answered)
  const [{ data: amazonRow }, { data: amazonConn }] = s.amazon_shipment_id ? await Promise.all([
    supabase.from('amazon_inbound').select('*').eq('shipment_id', s.id).maybeSingle(),
    supabase.from('amazon_connections').select('last_error').eq('company_code', s.company_code ?? '').maybeSingle(),
  ]) : [{ data: null }, { data: null }];
  const amazonView = amazonBoxView(s, (amazonRow as any) ?? null);
  const vendorIds = [...new Set((remarks ?? []).map((r: any) => r.vendor_id).filter(Boolean))];
  const { data: suppliers } = vendorIds.length
    ? await supabase.from('vendors').select('id, code, name, kind, contact_name, phone, email, city, country, lead_time_days, payment_terms').in('id', vendorIds).order('name')
    : { data: [] as any[] };
  // SHP-08: counts (who, when), shortage follow-up, the case for each line, and the count history
  const itemIds = (lines ?? []).map((l) => l.id);
  const [{ data: receipts }, { data: itemCases }, { data: history }] = itemIds.length ? await Promise.all([
    supabase.from('v_box_receipts').select('*').in('id', itemIds),
    supabase.from('v_cases').select('id, entity_id, status, assigned_name, rule').eq('entity_type', 'shipment_items').in('entity_id', itemIds).order('id', { ascending: false }),
    supabase.from('v_receipt_history').select('*').eq('shipment_id', Number(id)).order('at', { ascending: false }).limit(100),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const contents = (lines ?? []).map((l) => {
    const r = (receipts ?? []).find((x: any) => x.id === l.id) as any;
    const c = (itemCases ?? []).find((x: any) => x.entity_id === l.id) as any;
    return {
      ...l, remarks: (remarks ?? []).find((x) => x.id === l.purchase_line_id)?.remarks ?? null,
      counted_by_name: r?.counted_by_name ?? null, counted_at: r?.counted_at ?? null, amazon_case_id: r?.amazon_case_id ?? null,
      outcome: r?.outcome ?? null, outcome_gbp: r?.outcome_gbp == null ? null : Number(r.outcome_gbp),
      case_id: c?.id ?? null, case_status: c?.status ?? null, case_owner: c?.assigned_name ?? null,
    };
  });
  const names = new Map((lines ?? []).map((l) => [l.id, l.product_name]));
  // SUP-01/SUP-04: what the courier charged on this box comes to per kg (shown to whoever enters the box); SUP-03: its courier bills
  const sent = s.created_on as string | null;
  const near = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const [{ data: courierRows }, { data: billLinks }, { data: nearby }, { data: pendingDel }, { data: courierList }, { data: boxPaidBy }, { data: boxPay }, { data: costRows }] = await Promise.all([
    supabase.from('v_box_courier').select('currency, units, courier, weight_used, weight_assumed, courier_per_kg, vendor_id').eq('shipment_id', s.id),
    supabase.from('courier_invoice_boxes').select('invoice_id').eq('shipment_id', s.id),
    sent ? supabase.from('shipments').select('id, box_no, amazon_shipment_id, created_on').neq('id', s.id).gte('created_on', near(sent, -14)).lte('created_on', near(sent, 14)).order('created_on').limit(60)
         : Promise.resolve({ data: [] as any[] }),
    // SHP-09: a deletion request waiting for the super admin
    supabase.from('v_shipment_deletion_requests').select('id, reason, requested_by, requested_by_name, requested_at').eq('shipment_id', s.id).eq('status', 'pending').maybeSingle(),
    // SUP-13: couriers from the supplier catalogue, suggested in the Courier box
    supabase.from('vendors').select('name').eq('kind', 'courier').eq('active', true).order('name'),
    // PAY-05 AC3: what has been paid for this box (goods + courier), per supplier
    canViewMoney(me) ? supabase.from('v_box_payment_details')
      .select('payment_id, vendor_name, on_this_box, payment_amount, currency, amount_gbp, fx_rate, paid_on, method, reference, other_boxes, boxes_paid')
      .eq('shipment_id', s.id).order('paid_on') : Promise.resolve({ data: [] as any[] }),
    canViewMoney(me) ? supabase.from('v_box_payments').select('vendor_id, company_code, currency, goods, courier, value, paid, left_to_pay, pay_status').eq('shipment_id', s.id)
                     : Promise.resolve({ data: [] as any[] }),
    // SHP-13: the box's cost product by product (product cost and courier, per unit and in total)
    canViewMoney(me) ? supabase.from('v_payable_portions').select('product_name, invoice_no, currency, units, unit_price, courier_per_unit, paid').eq('shipment_id', s.id).order('product_name')
      : Promise.resolve({ data: [] as any[] })
  ]);
  // PAY-12 AC3: the other boxes of a payment that paid several, so the box page shows the whole payment
  const multiPay = [...new Set(((boxPaidBy ?? []) as any[]).filter((d) => d.boxes_paid > 1).map((d) => d.payment_id as number))];
  const { data: sibRows } = multiPay.length ? await supabase.from('v_box_payment_details')
    .select('payment_id, shipment_id, box_label, box_sent_on, on_this_box').in('payment_id', multiPay).order('box_sent_on') : { data: [] as any[] };
  const siblingsOf = new Map<number, { shipment_id: number; box_label: string; on_this_box: number }[]>();
  for (const b of (sibRows ?? []) as any[]) siblingsOf.set(b.payment_id, [...(siblingsOf.get(b.payment_id) ?? []), b]);
  const payLeftOver = (d: { payment_id: number; payment_amount: number }) =>
    Math.round((Number(d.payment_amount) - (siblingsOf.get(d.payment_id) ?? []).reduce((n, b) => n + Number(b.on_this_box), 0)) * 100) / 100;
  const billIds = (billLinks ?? []).map((b: any) => b.invoice_id);
  const { data: bills } = billIds.length ? await supabase.from('v_courier_invoices').select('*').in('id', billIds).order('invoice_date') : { data: [] as any[] };
  const nearIds = (nearby ?? []).map((b: any) => b.id);
  const { data: nearCovered } = nearIds.length ? await supabase.from('courier_invoice_boxes').select('shipment_id').in('shipment_id', nearIds) : { data: [] as any[] };
  const coveredSet = new Set((nearCovered ?? []).map((x: any) => x.shipment_id));
  const boxLabel = (b: any) => b.amazon_shipment_id ? `${b.amazon_shipment_id}${b.box_no ? ` box ${b.box_no}` : ''}` : b.box_no ? `Box ${b.box_no}` : `Box #${b.id}`;
  const breakdown = boxBreakdown((costRows ?? []) as any[]);
  const mainCourier = (courierRows ?? []).slice().sort((a: any, b: any) => Number(b.courier) - Number(a.courier))[0] as any;

  return (
    <div className="space-y-4">
      <Link href="/shipments" className="text-sm text-slate-500 hover:underline">← Shipments</Link>
      <header>
        <h1 className="text-xl font-semibold">{s.amazon_shipment_id ?? (s.box_no ? `Box ${s.box_no}` : `Shipment #${s.id}`)}</h1>
        <p className="text-sm text-slate-500">
          {s.company_code} · {s.channel ?? ''} · {monthLabel(s.period_month)} · sent {dateLabel(s.created_on)}
          {s.uk_shipment_id && ` · ${s.uk_shipment_id}`}{s.import_ref && ` · imported`}
        </p>
        {/* PUR-09 AC3 / PAY-05 AC3: what the box cost, what has been paid and what is left, per supplier */}
        {!!boxPay?.length && (
          <div className="mt-2 flex flex-wrap gap-3">{boxPay.map((b: any) => (
            <div key={`${b.vendor_id}-${b.currency}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums dark:border-slate-700">
              <span>Total <b>{fmtCur(b.value, b.currency)}</b> <span className="text-xs text-slate-500">(goods {fmtCur(b.goods, b.currency)} + courier {fmtCur(b.courier, b.currency)})</span></span>
              {/* PAY-08: paid in green, left to pay in red */}
              <span>Paid <b className={payTone('paid', b.paid)}>{fmtCur(b.paid, b.currency)}</b></span>
              <span>Left to pay <b className={payTone('left', b.left_to_pay)}>{fmtCur(b.left_to_pay, b.currency)}</b></span>
              <span className={`rounded px-1.5 py-0.5 text-xs ${b.pay_status === 'paid' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : b.pay_status === 'part' ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                {b.pay_status === 'paid' ? 'Paid' : b.pay_status === 'part' ? 'Part paid' : 'Unpaid'}</span>
              {isAdmin(me) && b.pay_status !== 'paid' && <Link className="btn text-xs" href={`/reconciliation/pay?vendor=${b.vendor_id}&company=${b.company_code}&box=${s.id}`}>Pay this box</Link>}
            </div>
          ))}</div>
        )}
        {/* PAY-11 AC1: how this box was paid: Wise, the transfer number, the date, and the whole payment if it paid other boxes too */}
        {!!boxPaidBy?.length && (
          <div className="mt-2 space-y-2">{(boxPaidBy as (BoxPaymentDetail & { vendor_name: string })[]).map((d) => (
            <div key={d.payment_id} className="rounded-lg border-2 border-emerald-300 bg-emerald-50 px-3 py-2 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-semibold text-emerald-900 dark:text-emerald-200">Paid by {d.method ?? 'a payment'}</span>
                {d.reference
                  ? <span>Transaction <b className="tabular-nums">{d.reference}</b></span>
                  : <span className="text-amber-700 dark:text-amber-400">no transaction number recorded</span>}
                <span>on <b>{dateLabel(d.paid_on)}</b></span>
                {d.amount_gbp != null && d.currency !== 'GBP' && <span className="text-slate-600 dark:text-slate-300">£{Number(d.amount_gbp).toLocaleString('en-GB', { minimumFractionDigits: 2 })} left the account{d.fx_rate ? ` (at ${d.fx_rate})` : ''}</span>}
                {isAdmin(me) && <Link href={`/reconciliation/payments/${d.payment_id}`} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">Change payment</Link>}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{d.vendor_name} · {paidShare(d)}</div>
              {/* PAY-12 AC3: every box this one payment paid, linked, and the sum */}
              {(siblingsOf.get(d.payment_id)?.length ?? 0) > 1 && (
                <div className="mt-2 rounded border border-sky-300 bg-sky-50 px-2 py-1.5 text-xs dark:border-sky-800 dark:bg-sky-950/40">
                  <div className="font-semibold text-sky-900 dark:text-sky-200">This one payment of {money(d.payment_amount, d.currency as 'INR' | 'GBP')} paid {siblingsOf.get(d.payment_id)!.length} boxes:</div>
                  <ul className="mt-1 space-y-0.5">{siblingsOf.get(d.payment_id)!.map((b) => (
                    <li key={b.shipment_id} className="flex justify-between gap-3 tabular-nums">
                      {b.shipment_id === s.id ? <b>{b.box_label} (this box)</b>
                        : <Link href={`/shipments/${b.shipment_id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{b.box_label}</Link>}
                      <span>{money(b.on_this_box, d.currency as 'INR' | 'GBP')}</span></li>))}
                  </ul>
                  {payLeftOver(d) > 0.005 && <div className="mt-1 text-amber-700 dark:text-amber-400">{money(payLeftOver(d), d.currency as 'INR' | 'GBP')} of it is not on a box yet</div>}
                </div>
              )}
            </div>
          ))}</div>
        )}
      </header>
      {s.tracking_no && (
        <TrackingCard shipmentId={s.id} trackingNo={s.tracking_no} t={(tracking as any) ?? null} boxStatus={s.status}
          enabled={!!process.env.TRACK17_API_KEY} canRefresh={!!me && isStaff(me)} />
      )}
      {amazonView && (
        <AmazonCard shipmentId={s.id} amazonId={s.amazon_shipment_id} v={amazonView} canRefresh={!!me && isStaff(me)}
          error={(amazonConn as any)?.last_error ?? null} />
      )}
      {/* SHP-14: the supplier(s) of this box */}
      {!!suppliers?.length && (
        <section className="card">
          <h2 className="mb-2 font-medium">Supplier{suppliers.length > 1 ? 's' : ''}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {suppliers.map((v: any) => (
              <div key={v.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                <div><Link href={`/suppliers/${v.id}`} className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">{v.name}</Link>
                  <span className="ml-2 text-xs text-slate-500">{[v.code, kindLabel(v.kind), [v.city, SUPPLIER_COUNTRIES.find((c) => c.key === v.country?.trim())?.label ?? v.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span></div>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-slate-600 dark:text-slate-300">
                  <dt className="text-slate-500">Contact</dt><dd>{v.contact_name ?? '—'}</dd>
                  <dt className="text-slate-500">Phone</dt><dd>{v.phone ? <a href={`tel:${v.phone}`} className="hover:underline">{v.phone}</a> : '—'}</dd>
                  <dt className="text-slate-500">Email</dt><dd>{v.email ? <a href={`mailto:${v.email}`} className="hover:underline">{v.email}</a> : '—'}</dd>
                  {v.lead_time_days != null && <><dt className="text-slate-500">Lead time</dt><dd>{v.lead_time_days} days</dd></>}
                  {v.payment_terms && <><dt className="text-slate-500">Payment terms</dt><dd>{v.payment_terms}</dd></>}
                </dl>
              </div>
            ))}
          </div>
        </section>
      )}
      {/* SHP-13: what this box cost, product by product: product cost and courier, per unit and in total */}
      {breakdown.length > 0 && (
        <section className="card overflow-x-auto">
          <h2 className="mb-2 font-medium">Cost breakdown</h2>
          {breakdown.map((g) => (
            <table key={g.currency} className="table mb-2">
              <thead><tr><th>Product</th><th>Invoice</th><th className="num">Units</th><th className="num">Product cost / unit</th><th className="num">Product cost</th><th className="num">Courier / unit</th><th className="num">Courier</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Left to pay</th></tr></thead>
              <tbody>
                {g.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.product_name}</td><td className="text-xs">{l.invoice_no ?? '—'}</td><td className="num">{l.units}</td>
                    <td className="num">{fmtCur(l.unit_price, g.currency, 2)}</td><td className="num">{fmtCur(l.goods, g.currency, 2)}</td>
                    <td className="num">{fmtCur(l.courier_per_unit, g.currency, 2)}</td><td className="num">{fmtCur(l.courier, g.currency, 2)}</td>
                    <td className="num font-medium">{fmtCur(l.value, g.currency, 2)}</td>
                    <td className={`num ${payTone('paid', l.paid)}`}>{fmtCur(l.paid, g.currency, 2)}</td><td className={`num ${payTone('left', l.left)}`}>{fmtCur(l.left, g.currency, 2)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-semibold">
                  <td colSpan={2}>Total</td><td className="num">{g.total.units}</td><td />
                  <td className="num">{fmtCur(g.total.goods, g.currency, 2)}</td><td />
                  <td className="num">{fmtCur(g.total.courier, g.currency, 2)}</td>
                  <td className="num">{fmtCur(g.total.value, g.currency, 2)}</td>
                  <td className={`num ${payTone('paid', g.total.paid)}`}>{fmtCur(g.total.paid, g.currency, 2)}</td><td className={`num ${payTone('left', g.total.left)}`}>{fmtCur(g.total.left, g.currency, 2)}</td>
                </tr>
              </tbody>
            </table>
          ))}
        </section>
      )}
      {pendingDel && (isStaff(me) ? (
        <DeleteBox shipmentId={s.id} label={boxLabel(s)} pending={pendingDel as any} me={{ id: me.id, superAdmin: isSuperAdmin(me), admin: isAdmin(me) }} />
      ) : <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">Deletion of this box has been asked for; waiting for the super admin.</p>)}
      {saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Purchase saved: {saved} product{saved === '1' ? '' : 's'} in this box.</p>}
      {created && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Shipment created. Now add the purchases that are in it.</p>}
      {me.role !== 'viewer' && (
        <div className="flex flex-wrap gap-2">
          <Link href={`/purchases/new?shipment=${s.id}`} className="btn">+ Add purchase to this shipment</Link>
          {s.status === 'in_transit' && <Link href={`/shipments/pack?box=${s.id}`} className="btn-ghost border border-slate-300 dark:border-slate-700">+ Add lines already bought</Link>}
        </div>
      )}
      {/* LOS-04: a lost box can be recorded as losses, one per product, filled in from its contents */}
      {s.status === 'lost' && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <span>This box is marked lost.{lostUnits ? ` ${lostUnits} unit${lostUnits === 1 ? '' : 's'} already recorded as losses.` : ''}</span>
          {me.role !== 'viewer' && <Link href={`/losses/new?shipment=${s.id}`} className="btn">Record as loss</Link>}
          {lostUnits > 0 && <Link href={`/losses?month=${new Date().toISOString().slice(0, 7)}-01`} className="underline">See losses</Link>}
        </div>
      )}
      {!lines?.length && <p className="text-sm text-slate-500">No products in this shipment yet.</p>}
      {/* SUP-01 / SUP-04: the courier charged on this box, per kg */}
      {(courierRows ?? []).some((c: any) => Number(c.courier) > 0) && (
        <section className="card flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
          <h2 className="font-medium">Courier on this box</h2>
          {(courierRows ?? []).filter((c: any) => Number(c.courier) > 0).map((c: any) => (
            <span key={c.currency} className="tabular-nums">
              {fmtCur(Number(c.courier), c.currency)} for {c.units} units · {Number(c.weight_used)} kg{c.weight_assumed ? ' (assumed: enter the weight below)' : ''} ·{' '}
              <strong>{fmtCur(Number(c.courier_per_kg), c.currency, 2)} per kg</strong>
            </span>
          ))}
        </section>
      )}
      <ReceiveForm shipment={s} contents={contents as any} canEdit={me.role !== 'viewer'} admin={isAdmin(me)} superAdmin={isSuperAdmin(me)} />
      {/* SUP-03: the courier's own bill for this box */}
      <section className="card space-y-3">
        <h2 className="font-medium">Courier invoice</h2>
        {(bills ?? []).length ? (
          <ul className="space-y-1 text-sm">{(bills ?? []).map((b: any) => (
            <li key={b.id}>
              {b.storage_path ? <a href={`/shipments/courier-file/${b.id}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline dark:text-indigo-400">{b.invoice_no}</a> : b.invoice_no}
              {' · '}{dateLabel(b.invoice_date)} · {fmtCur(Number(b.amount), b.currency, 2)}{b.courier ? ` · ${b.courier}` : ''} · covers {b.boxes} box{b.boxes === 1 ? '' : 'es'}
              <span className="text-slate-500"> · uploaded by {b.uploaded_by_name ?? '—'}</span>
            </li>
          ))}</ul>
        ) : <p className="text-sm text-amber-700 dark:text-amber-400">No courier invoice yet. Upload the courier&apos;s bill for this box (and any boxes sent with it).</p>}
        {me.role !== 'viewer' && (
          <CourierInvoiceForm box={{ id: s.id, label: boxLabel(s), sent: s.created_on ? dateLabel(s.created_on) : null, covered: billIds.length > 0 }}
            others={(nearby ?? []).map((b: any) => ({ id: b.id, label: boxLabel(b), sent: b.created_on ? dateLabel(b.created_on) : null, covered: coveredSet.has(b.id) }))}
            vendorId={mainCourier?.vendor_id ?? null} currency={(mainCourier?.currency ?? 'INR') as 'INR' | 'GBP'} company={s.company_code ?? ''}
            couriers={(courierList ?? []).map((c: any) => c.name)}
            today={new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())} />
        )}
      </section>
      {/* SHP-09: deleting a box needs the super admin's approval */}
      {isStaff(me) && !pendingDel && (
        <DeleteBox shipmentId={s.id} label={boxLabel(s)} pending={(pendingDel as any) ?? null}
          me={{ id: me.id, superAdmin: isSuperAdmin(me), admin: isAdmin(me) }} />
      )}
      {(history?.length ?? 0) > 0 && (
        <section className="card">
          <h2 className="mb-2 font-medium">Count history</h2>
          <ul className="space-y-1 text-sm">
            {history!.map((h: any) => (
              <li key={h.id}>
                <span className="text-slate-500">{new Date(h.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })}</span>
                {' · '}{h.by_name ?? 'System'} · {names.get(h.item_id) ?? 'Product'}:
                {h.old_received !== h.new_received && <> received {h.old_received} → {h.new_received}</>}
                {h.old_defective !== h.new_defective && <> defective {h.old_defective} → {h.new_defective}</>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
