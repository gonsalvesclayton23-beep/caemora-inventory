'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { savePurchase, searchProducts, type ProductHit, type PurchaseInput } from '../actions';
import { catalogueCost, FBM_ADDRESSES, listingCodes, offCatalogue, purchaseProblems } from '@/lib/purchaseEntry';
import { money, monthLabel } from '@/lib/format';
import { uploadInvoiceFile, type UploadedFile } from '@/lib/invoiceUpload';
import { increaseNotice } from '@/lib/supplier';
import { NewSupplierForm } from '../../suppliers/forms';

interface Props {
  companies: { code: string; name: string }[];
  vendors: { id: number; name: string; default_currency: 'INR' | 'GBP' }[];
  months: { month: string; status: string }[];
  defaultMonth: string;
  today: string;
  shipments: { id: number; company_code: string | null; label: string }[];
  thresholds: { priceChangePct: number; suspectInrBelow: number; rateTolerancePct: number };
  initialShipment?: { id: number; company_code: string | null };
  initialVendorId?: number;   // SUP-13 AC5: from a supplier's page
  nextBoxNos: Record<string, string>;   // PUR-09 AC1, SHP-10: by month (YYYY-MM-01)
}

interface Line {
  key: number;
  product: ProductHit;
  listingId: number | null;
  qty: string;
  unitPrice: string;
  courierPerUnit: string;
  remarks: string;
  increaseReason: string;
  typed: boolean;            // PUR-22: price or courier typed over (otherwise the catalogue's figures, in the purchase's currency)
  catalogueReason: string;   // PUR-22: why they aren't the catalogue's
}

const n = (s: string) => (s.trim() === '' ? null : Number(s));

export function warningsFor(line: Line, currency: 'INR' | 'GBP', t: Props['thresholds']): string[] {
  const w: string[] = [];
  const price = n(line.unitPrice);
  const courier = n(line.courierPerUnit) ?? 0;
  const last = line.product.last && line.product.last.currency === currency ? line.product.last : null;
  if (price == null || price === 0) w.push('Price is blank');
  if (currency === 'INR' && price != null && price > 0 && price < t.suspectInrBelow) w.push(`₹${price} looks like a £ price`);
  if (last?.unit_price && price != null && Math.abs(price - last.unit_price) / last.unit_price * 100 > t.priceChangePct)
    w.push(`Price was ${money(last.unit_price, currency)} last time`);
  if (last && courier !== Number(last.courier_per_unit)) w.push(`Courier was ${money(last.courier_per_unit, currency)}/unit last time`);
  if (price != null && courier > price) w.push('Courier is more than the product price');
  const agreed = line.product.agreed_courier_per_unit;
  if (agreed != null && line.product.agreed_courier_currency === currency && courier > agreed * (1 + t.rateTolerancePct / 100))
    w.push(`Courier is above the agreed ${money(agreed, currency)}/unit`);
  return w;
}

export default function PurchaseForm(props: Props) {
  const { companies, vendors, months, shipments, thresholds } = props;
  const peace = vendors.find((v) => v.id === props.initialVendorId) ?? vendors.find((v) => v.name === 'Peace Enterprises') ?? vendors[0];


  const [company, setCompany] = useState(props.initialShipment?.company_code ?? companies[0]?.code ?? '');
  const [vendorId, setVendorId] = useState<number>(peace?.id ?? 0);
  // SUP-12: a supplier added here joins the list and is chosen
  const [vendorList, setVendorList] = useState(vendors);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [currency, setCurrency] = useState<'INR' | 'GBP'>(peace?.default_currency ?? 'INR');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(props.today);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  // INV-01: the purchase is filed in its invoice's month
  const month = invoiceDate ? `${invoiceDate.slice(0, 7)}-01` : '';
  const [shipMode, setShipMode] = useState<'new' | 'existing' | 'none'>(props.initialShipment ? 'existing' : 'new');
  const [shipId, setShipId] = useState<number | ''>(props.initialShipment?.id ?? '');
  const [ship, setShip] = useState({ boxNo: '', amazonShipmentId: '', trackingNo: '', courier: '', createdOn: props.today, weightKg: '' });
  // PUR-09 AC1 / SHP-10: the box number fills itself in (one after the month's highest, any company) until it is typed over
  const [boxNoTyped, setBoxNoTyped] = useState(false);
  const boxNo = boxNoTyped ? ship.boxNo : props.nextBoxNos[month] ?? '1';
  const [lines, setLines] = useState<Line[]>([]);
  const [errors, setErrors] = useState<string[]>([]);   // PUR-24: every problem at once
  const setError = (e: string | null) => setErrors(e ? [e] : []);
  const [pending, start] = useTransition();
  const keyRef = useRef(1);

  // PUR-22 (was PUR-16 AC2 / PUR-19 AC2, locked): price and courier per unit start as the product's agreed figures in the
  // Products catalogue and can be typed over; a figure that isn't the catalogue's needs a reason and is flagged
  const costOf = (p: ProductHit) => catalogueCost(p, currency);
  const priced = (l: Line): Line => { if (l.typed) return l; const c = costOf(l.product); return 'error' in c ? { ...l, unitPrice: '', courierPerUnit: '' } : { ...l, unitPrice: String(c.unitPrice), courierPerUnit: String(c.courierPerUnit) }; };
  const offOf = (l: Line) => offCatalogue(l.product, currency, n(l.unitPrice), n(l.courierPerUnit));
  const shown = lines.map(priced);
  const settled = months.find((m) => m.month === month)?.status === 'settled';
  const total = shown.reduce((s, l) => s + ((n(l.unitPrice) ?? 0) + (n(l.courierPerUnit) ?? 0)) * (n(l.qty) ?? 0), 0);
  const units = lines.reduce((s, l) => s + (n(l.qty) ?? 0), 0);
  // PUR-13: where the new box goes
  const [dest, setDest] = useState<'' | 'FBA' | 'FBM'>('');
  const [fbmAddress, setFbmAddress] = useState<string>(FBM_ADDRESSES[0]);

  function onVendor(id: number) {
    setVendorId(id);
    const v = vendorList.find((x) => x.id === id);
    if (v) setCurrency(v.default_currency);
  }


  function addProduct(p: ProductHit) {
    const listing = p.listings.find((l) => l.company_code === company) ?? null;
    // PUR-23: the product just added goes on top, so it is the one in front of you
    setLines((ls) => [{ key: keyRef.current++, product: p, listingId: listing?.id ?? null, qty: '', unitPrice: '', courierPerUnit: '', remarks: '', increaseReason: '', typed: false, catalogueReason: '' }, ...ls]);
    setSearching(false);
  }
  // PUR-17 AC1: the search closes once a product is added; "+ Add another product to this box" opens it again
  const [searching, setSearching] = useState(true);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function submit() {
    // PUR-24: every problem is listed together (date, quantities, prices, reasons, destination, FBA ID)
    // SUP-04: every increase needs its reason; PUR-22: so does a figure that isn't the catalogue's; PUR-13 AC1: FBA needs its ID
    const problems = purchaseProblems({
      invoiceDate, newBox: shipMode === 'new', destination: dest, amazonShipmentId: ship.amazonShipmentId,
      lines: shown.map((l) => ({
        name: l.product.name, qty: n(l.qty), price: n(l.unitPrice), courier: n(l.courierPerUnit) ?? 0, off: offOf(l), reason: l.catalogueReason,
        increase: increaseNotice({ courier: n(l.courierPerUnit) ?? 0, price: n(l.unitPrice) }, l.product.lastByVendor?.[vendorId] ?? null, currency),
        increaseReason: l.increaseReason,
      })),
    });
    if (shipMode === 'existing' && !shipId) problems.push('Choose the box to add these products to.');
    setErrors(problems);
    if (problems.length) return;
    const input: PurchaseInput = {
      month, company, vendorId, currency, invoiceNo, invoiceDate,
      shipment: shipMode === 'new' ? { mode: 'new', ...ship, boxNo, destination: dest, address: dest === 'FBM' ? fbmAddress : '' } : shipMode === 'existing' && shipId ? { mode: 'existing', id: Number(shipId) } : { mode: 'none' },
      lines: shown.map((l) => ({
        productId: l.product.id, listingId: l.product.listings.find((x) => x.company_code === company)?.id ?? null,
        description: l.product.name, qty: n(l.qty) ?? 0, unitPrice: n(l.unitPrice), courierPerUnit: n(l.courierPerUnit) ?? 0, remarks: l.remarks,
        increaseReason: l.increaseReason, catalogueReason: l.catalogueReason,
      })),
    };
    start(async () => {
      try {
        // INV-02: upload the invoice first (once), then save the purchase with it
        let file = uploaded;
        if (invoiceFile && !file) {
          file = await uploadInvoiceFile(invoiceFile, company, invoiceDate);
          setUploaded(file);
        }
        const res = await savePurchase({ ...input, invoiceFile: file });
        if (res?.error) setErrors((res as { errors?: string[] }).errors ?? [res.error]);
      } catch (err) {
        // UI-09: saving goes back to Purchases (PUR-18) by a redirect, which reaches here as an error: let Next.js handle it
        unstable_rethrow(err);
        setError((err as Error).message);
      }
    });
  }

  return (
    <div className="space-y-4">
      <section className="card grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Company">
          <select className="input" value={company} onChange={(e) => setCompany(e.target.value)}>
            {companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Vendor">
          <select className="input" value={vendorId} onChange={(e) => onVendor(Number(e.target.value))}>
            {vendorList.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          {!addingSupplier && <button type="button" className="mt-1 text-xs text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setAddingSupplier(true)}>+ New supplier</button>}
        </Field>
        {addingSupplier && (
          <div className="rounded-lg border border-slate-200 p-3 sm:col-span-2 lg:col-span-4 dark:border-slate-800">
            <p className="mb-2 text-sm font-medium">New supplier</p>
            <NewSupplierForm compact onCancel={() => setAddingSupplier(false)} onAdded={(v) => {
              setVendorList((xs) => [...xs, v].sort((a, b) => a.name.localeCompare(b.name)));
              setVendorId(v.id); setCurrency(v.default_currency); setAddingSupplier(false);
            }} />
          </div>
        )}
        <Field label="Currency">
          <div className="flex gap-2">
            {(['INR', 'GBP'] as const).map((c) => (
              <button key={c} type="button" onClick={() => setCurrency(c)} className={`flex-1 rounded-lg border px-3 py-2 ${currency === c ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200' : 'border-slate-300 dark:border-slate-700'}`}>{c === 'INR' ? '₹ Rupees' : '£ Pounds'}</button>
            ))}
          </div>
        </Field>
        <Field label="Invoice no.">
          <input className="input" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="e.g. PE-131" />
          {!invoiceNo.trim() && <p className="mt-1 text-xs text-amber-600">No invoice number: this will be flagged.</p>}
        </Field>
        <Field label="Invoice date *">
          <input className="input" type="date" required value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">{month ? `Filed under ${monthLabel(month)}` : 'Required'}</p>
        </Field>
        <Field label="Invoice file (PDF or photo)">
          <input className="input py-1.5 text-sm" type="file" accept="application/pdf,image/*"
            onChange={(e) => { setInvoiceFile(e.target.files?.[0] ?? null); setUploaded(null); }} />
          <p className="mt-1 text-xs text-slate-500">{uploaded ? 'Uploaded.' : invoiceFile ? `${invoiceFile.name} will be uploaded on save` : 'Optional now; can be added later under Invoices'}</p>
        </Field>
      </section>
      {settled && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">This month is settled. Only an admin can add to it.</p>}

      {/* PUR-09: the purchase is a box */}
      <section className="card space-y-3">
        <h2 className="font-medium">Box</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {([['new', 'New box'], ['existing', 'Add to a box already made'], ['none', 'Not boxed yet']] as const).map(([v, label]) => (
            <label key={v} className="flex items-center gap-1"><input type="radio" checked={shipMode === v} onChange={() => setShipMode(v)} /> {label}</label>
          ))}
        </div>
        {shipMode === 'new' && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Box no."><input className="input" value={boxNo} onChange={(e) => { setBoxNoTyped(true); setShip({ ...ship, boxNo: e.target.value }); }} /></Field>
              {/* PUR-14: date sent and weight are optional */}
              <Field label="Date sent (optional)"><input className="input" type="date" value={ship.createdOn} onChange={(e) => setShip({ ...ship, createdOn: e.target.value })} /></Field>
              <Field label="Box weight (kg, optional)"><input className="input" inputMode="decimal" placeholder="e.g. 23" value={ship.weightKg} onChange={(e) => setShip({ ...ship, weightKg: e.target.value })} /></Field>
            </div>
            {/* PUR-13: FBA = Amazon warehouse (needs the Amazon shipment ID); FBM = home */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Destination *">
                <select className="input" value={dest} onChange={(e) => setDest(e.target.value as '' | 'FBA' | 'FBM')}>
                  <option value="">Choose…</option>
                  <option value="FBA">FBA: Amazon warehouse</option>
                  <option value="FBM">FBM: home</option>
                </select>
              </Field>
              {dest === 'FBA' && <Field label="Amazon shipment ID *"><input className="input uppercase" value={ship.amazonShipmentId} onChange={(e) => setShip({ ...ship, amazonShipmentId: e.target.value })} placeholder="FBA15…" /></Field>}
              {dest === 'FBM' && <Field label="Address">
                <select className="input" value={fbmAddress} onChange={(e) => setFbmAddress(e.target.value)}>{FBM_ADDRESSES.map((a) => <option key={a}>{a}</option>)}</select>
              </Field>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Tracking no. (optional)">
                <input className="input" value={ship.trackingNo} onChange={(e) => setShip({ ...ship, trackingNo: e.target.value })} />
                {/* PUR-15: a box with no tracking number is a to-do until it is added */}
                {!ship.trackingNo.trim() && <p className="mt-1 text-xs text-amber-600">No tracking number: this box will be flagged as a to-do until it is added.</p>}
              </Field>
              <Field label="Courier (optional)"><input className="input" value={ship.courier} onChange={(e) => setShip({ ...ship, courier: e.target.value })} /></Field>
            </div>
          </>
        )}
        {shipMode === 'existing' && (
          <select className="input" value={shipId} onChange={(e) => setShipId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Choose a box in transit…</option>
            {shipments.filter((s) => !s.company_code || s.company_code === company).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        )}
        {shipMode === 'none' && <p className="text-xs text-slate-500">The products are listed as &quot;Not in a box yet&quot; until they are put in a box.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-medium">Products</h2>
        {/* PUR-16 AC1: products come from the Products catalogue only; PUR-17: several products in one box */}
        {(searching || !lines.length) && <ProductSearch company={company} onPick={addProduct} />}
        {lines.length === 0 && <p className="text-sm text-slate-500">Search above to add products from the Products catalogue.</p>}
        <ul className="space-y-3">
          {shown.map((l) => {
            const w = warningsFor(l, currency, thresholds);
            const listing = l.product.listings.find((x) => x.company_code === company);
            const codes = listingCodes(listing);
            const cost = costOf(l.product);
            const lineTotal = ((n(l.unitPrice) ?? 0) + (n(l.courierPerUnit) ?? 0)) * (n(l.qty) ?? 0);
            return (
              <li key={l.key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{l.product.name}</div>
                    {/* PUR-21: a variant is bought as itself */}
                    {l.product.variant_of != null && <div className="text-xs text-amber-700 dark:text-amber-400">Variant of {l.product.parent_name ?? 'its parent'}{l.product.variant_label ? ` · ${l.product.variant_label}` : ''}</div>}
                    {/* PUR-17 AC1: its FNSKU, ASIN and SKU for this company; missing ones stand out */}
                    <div className="mt-0.5 flex flex-wrap gap-1 text-xs">
                      {l.product.cae_code && <span className="tabular-nums text-slate-500">{l.product.cae_code}</span>}
                      {listing && <span className="text-slate-500">{company} · {listing.channel}</span>}
                      {([['FNSKU', codes.fnsku], ['ASIN', codes.asin], ['SKU', codes.sku]] as const).map(([c, v]) => v
                        ? <span key={c} className="rounded bg-slate-100 px-1 dark:bg-slate-800">{c} {v}</span>
                        : <span key={c} className="rounded bg-amber-100 px-1 font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">No {c}</span>)}
                    </div>
                    {codes.missing.length > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">Add the missing codes on the product&apos;s page in the Products catalogue.</div>}
                  </div>
                  <button type="button" className="btn-ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove">✕</button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Field label="Qty *"><input className="input" inputMode="numeric" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} /></Field>
                  {/* PUR-22 AC1: filled in from the catalogue; can be typed over */}
                  <Field label="Price/unit"><input className="input" inputMode="decimal" value={l.unitPrice} onChange={(e) => update(l.key, { typed: true, unitPrice: e.target.value, courierPerUnit: l.courierPerUnit })} /></Field>
                  <Field label="Courier/unit"><input className="input" inputMode="decimal" value={l.courierPerUnit} onChange={(e) => update(l.key, { typed: true, courierPerUnit: e.target.value, unitPrice: l.unitPrice })} /></Field>
                </div>
                {(() => {
                  // PUR-22 AC2: a figure that isn't the catalogue's says so and needs a reason; it is flagged once saved
                  const off = offOf(l);
                  if (!off) return <p className="mt-1 text-xs text-slate-500">✓ As agreed in the Products catalogue.</p>;
                  return (
                    <label className="mt-2 block rounded-lg border border-red-300 bg-red-50 p-2 text-sm dark:border-red-800 dark:bg-red-950/40">
                      <span className="text-red-800 dark:text-red-300">⚠ {off}. This line will be flagged for review. Reason it differs *</span>
                      <input className="input mt-1" value={l.catalogueReason} onChange={(e) => update(l.key, { catalogueReason: e.target.value })} placeholder="e.g. supplier's new price from December: see invoice" />
                      {'error' in cost && <span className="mt-1 block text-xs"><Link href={`/products/${l.product.id}`} className="underline">Open the product</Link> to set its agreed cost.</span>}
                    </label>
                  );
                })()}
                <input className="input mt-2" placeholder="Remarks (optional)" value={l.remarks} onChange={(e) => update(l.key, { remarks: e.target.value })} />
                {/* SUP-04: a courier or price above this supplier's last line needs a reason, kept on the line */}
                {(() => {
                  const notice = increaseNotice({ courier: n(l.courierPerUnit) ?? 0, price: n(l.unitPrice) }, l.product.lastByVendor?.[vendorId] ?? null, currency);
                  if (!notice) return null;
                  const prev = l.product.lastByVendor?.[vendorId];
                  return (
                    <label className="mt-2 block rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-800 dark:bg-amber-950/40">
                      <span className="text-amber-800 dark:text-amber-300">{notice} since {prev?.invoice_no ? `invoice ${prev.invoice_no}` : 'last time'} ({monthLabel(prev!.period_month)}). Reason *</span>
                      <input className="input mt-1" value={l.increaseReason} onChange={(e) => update(l.key, { increaseReason: e.target.value })} placeholder="e.g. courier rate went up: see courier invoice" />
                    </label>
                  );
                })()}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <ul className="space-y-0.5">{w.map((x) => <li key={x} className="text-amber-700 dark:text-amber-400">⚠ {x}</li>)}</ul>
                  <span className="tabular-nums text-slate-600 dark:text-slate-300">{money(lineTotal, currency)}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {lines.length > 0 && !searching && (
          <button type="button" className="btn-ghost border border-dashed border-indigo-300 text-indigo-700 dark:border-indigo-700 dark:text-indigo-300" onClick={() => setSearching(true)}>+ Add another product to this box</button>
        )}
      </section>

      {/* PUR-24 AC1: every problem together, not one per press of Save */}
      {errors.length > 1 && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
          <p className="font-medium">Before saving, put these right:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      <div className="sticky bottom-16 z-10 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg md:bottom-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-sm">
          <div className="font-medium tabular-nums">{money(total, currency)}</div>
          <div className="text-slate-500">{lines.length} products · {units} units</div>
        </div>
        <div className="flex items-center gap-3">
          {errors.length > 0 && <span className="text-sm text-red-600">{errors.length === 1 ? errors[0] : `${errors.length} things to fix: see the list above`}</span>}
          <button className="btn" onClick={submit} disabled={pending || !lines.length}>{pending ? 'Saving…' : 'Save purchase'}</button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}

function ProductSearch({ company, onPick }: { company: string; onPick: (p: ProductHit) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<ProductHit[]>([]);
  const [searched, setSearched] = useState('');
  const [, start] = useTransition();

  useEffect(() => {
    const t = setTimeout(() => start(async () => { setHits(await searchProducts(q)); setSearched(q); }), 250);
    return () => clearTimeout(t);
  }, [q]);

  // PRD-09: names starting with what was typed first, then this company's products, at most 8
  const sorted = useMemo(() => {
    const t = q.trim().toLowerCase();
    const starts = (p: ProductHit) => Number(p.name.toLowerCase().startsWith(t));
    const mine = (p: ProductHit) => Number(p.listings.some((l) => l.company_code === company));
    return [...hits].sort((a, b) => starts(b) - starts(a) || mine(b) - mine(a)).slice(0, 8);
  }, [hits, company, q]);

  function pick(p: ProductHit) { onPick(p); setQ(''); setHits([]); }

  return (
    <div className="space-y-2">
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Start typing: product name, parent, CAE ID, FNSKU or ASIN…" />
      {sorted.length > 0 && (
        <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {sorted.map((p) => {
            const l = p.listings.find((x) => x.company_code === company);
            return (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p)} className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  <div className="text-sm">{p.cae_code && <span className="mr-1 tabular-nums text-xs text-slate-500">{p.cae_code}</span>}{p.parent_name && p.variant_of == null && <span className="text-xs text-slate-500">{p.parent_name} · </span>}{p.name}
                    {/* PUR-21 AC1: variants are found too, marked as such */}
                    {p.variant_of != null && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">Variant of {p.parent_name ?? 'a parent'}</span>}</div>
                  <div className="text-xs text-slate-500">
                    {l ? `${company} · ${[l.fnsku, l.asin, l.sku].filter(Boolean).join(' · ') || l.channel}` : `not yet listed for ${company}`}
                    {p.agreed_unit_price != null && ` · ${money(p.agreed_unit_price, p.agreed_price_currency as any)} + ${money(p.agreed_courier_per_unit, p.agreed_courier_currency as any)} courier`}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* PUR-16 AC1: a product that isn't in the catalogue is added there first, not here */}
      {q.trim().length >= 2 && searched === q && !sorted.length && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          &ldquo;{q.trim()}&rdquo; is not in the Products catalogue: add it in the Products catalogue first (with its cost and courier per unit), then choose it here.{' '}
          <Link href="/products" target="_blank" className="font-medium underline">Open Products catalogue</Link>
        </p>
      )}
    </div>
  );
}
