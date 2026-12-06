'use client';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { checkProductDuplicate, createProduct, savePurchase, searchProducts, type ProductHit, type PurchaseInput } from '../actions';
import { nextCaeCode } from '../../products/actions';
import { createNotice } from '@/lib/catalogue';
import { COST_CURRENCIES, CURRENCY_LABEL } from '@/lib/productCost';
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
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const keyRef = useRef(1);

  const settled = months.find((m) => m.month === month)?.status === 'settled';
  const total = lines.reduce((s, l) => s + ((n(l.unitPrice) ?? 0) + (n(l.courierPerUnit) ?? 0)) * (n(l.qty) ?? 0), 0);
  const units = lines.reduce((s, l) => s + (n(l.qty) ?? 0), 0);

  function onVendor(id: number) {
    setVendorId(id);
    const v = vendorList.find((x) => x.id === id);
    if (v) setCurrency(v.default_currency);
  }

  function addProduct(p: ProductHit) {
    const listing = p.listings.find((l) => l.company_code === company) ?? null;
    const sameCur = p.last && p.last.currency === currency ? p.last : null;
    const agreed = p.agreed_courier_per_unit != null && p.agreed_courier_currency === currency ? p.agreed_courier_per_unit : null;
    setLines((ls) => [...ls, {
      key: keyRef.current++, product: p, listingId: listing?.id ?? null, qty: '',
      unitPrice: sameCur?.unit_price != null ? String(Number(sameCur.unit_price)) : '',
      courierPerUnit: agreed != null ? String(Number(agreed)) : sameCur ? String(Number(sameCur.courier_per_unit)) : '',
      remarks: '', increaseReason: '',
    }]);
  }

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function submit() {
    setError(null);
    if (!invoiceDate) { setError('Enter the invoice date.'); return; }
    // SUP-04: every increase needs its reason before saving
    const missing = lines.find((l) => !l.increaseReason.trim() && increaseNotice({ courier: n(l.courierPerUnit) ?? 0, price: n(l.unitPrice) }, l.product.lastByVendor?.[vendorId] ?? null, currency));
    if (missing) { setError(`${missing.product.name}: give a reason for the increase.`); return; }
    if (shipMode === 'new' && !ship.createdOn) { setError('Enter the date the box was sent.'); return; }
    if (shipMode === 'new' && !ship.weightKg.trim()) { setError('Enter the box weight (kg), from the courier\'s waybill.'); return; }
    const input: PurchaseInput = {
      month, company, vendorId, currency, invoiceNo, invoiceDate,
      shipment: shipMode === 'new' ? { mode: 'new', ...ship, boxNo } : shipMode === 'existing' && shipId ? { mode: 'existing', id: Number(shipId) } : { mode: 'none' },
      lines: lines.map((l) => ({
        productId: l.product.id, listingId: l.product.listings.find((x) => x.company_code === company)?.id ?? null,
        description: l.product.name, qty: n(l.qty) ?? 0, unitPrice: n(l.unitPrice), courierPerUnit: n(l.courierPerUnit) ?? 0, remarks: l.remarks,
        increaseReason: l.increaseReason,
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
        if (res?.error) setError(res.error);
      } catch (err) {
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
              <Field label="Date sent *"><input className="input" type="date" required value={ship.createdOn} onChange={(e) => setShip({ ...ship, createdOn: e.target.value })} /></Field>
              <Field label="Box weight (kg) *"><input className="input" inputMode="decimal" placeholder="e.g. 23" value={ship.weightKg} onChange={(e) => setShip({ ...ship, weightKg: e.target.value })} /></Field>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-slate-500">More details (Amazon shipment ID, tracking no., courier): optional</summary>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Amazon shipment ID"><input className="input uppercase" value={ship.amazonShipmentId} onChange={(e) => setShip({ ...ship, amazonShipmentId: e.target.value })} placeholder="FBA15…" /></Field>
                <Field label="Tracking no."><input className="input" inputMode="numeric" value={ship.trackingNo} onChange={(e) => setShip({ ...ship, trackingNo: e.target.value })} /></Field>
                <Field label="Courier"><input className="input" value={ship.courier} onChange={(e) => setShip({ ...ship, courier: e.target.value })} /></Field>
              </div>
            </details>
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
        <ProductSearch company={company} onPick={addProduct} />
        {lines.length === 0 && <p className="text-sm text-slate-500">Search above to add products.</p>}
        <ul className="space-y-3">
          {lines.map((l) => {
            const w = warningsFor(l, currency, thresholds);
            const listing = l.product.listings.find((x) => x.company_code === company);
            const lineTotal = ((n(l.unitPrice) ?? 0) + (n(l.courierPerUnit) ?? 0)) * (n(l.qty) ?? 0);
            return (
              <li key={l.key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{l.product.name}</div>
                    <div className="text-xs text-slate-500">
                      {listing ? `${listing.channel}${listing.fnsku ? ` · ${listing.fnsku}` : ''}` : `No ${company} listing yet`}
                      {l.product.agreed_courier_per_unit != null && ` · agreed courier ${money(l.product.agreed_courier_per_unit, l.product.agreed_courier_currency)}`}
                    </div>
                  </div>
                  <button type="button" className="btn-ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove">✕</button>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <Field label="Qty"><input className="input" inputMode="numeric" value={l.qty} onChange={(e) => update(l.key, { qty: e.target.value })} /></Field>
                  <Field label={`Price/unit ${currency === 'INR' ? '₹' : '£'}`}><input className="input" inputMode="decimal" value={l.unitPrice} onChange={(e) => update(l.key, { unitPrice: e.target.value })} /></Field>
                  <Field label="Courier/unit"><input className="input" inputMode="decimal" value={l.courierPerUnit} onChange={(e) => update(l.key, { courierPerUnit: e.target.value })} /></Field>
                </div>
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
      </section>

      <div className="sticky bottom-16 z-10 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg md:bottom-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-sm">
          <div className="font-medium tabular-nums">{money(total, currency)}</div>
          <div className="text-slate-500">{lines.length} products · {units} units</div>
        </div>
        <div className="flex items-center gap-3">
          {error && <span className="text-sm text-red-600">{error}</span>}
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
  const [creating, setCreating] = useState(false);
  const blankDraft = { fnsku: '', asin: '', channel: 'FBA', productCost: '', productCurrency: 'INR', courierCost: '', courierCurrency: 'INR' };
  const [draft, setDraft] = useState(blankDraft);
  const [err, setErr] = useState<string | null>(null);
  const [, start] = useTransition();
  // PRD-08: is the new product already created? (name ignoring capitals/spaces/punctuation, or its FNSKU/ASIN)
  const [dup, setDup] = useState<Awaited<ReturnType<typeof checkProductDuplicate>> | null>(null);
  useEffect(() => {
    if (!creating) { setDup(null); return; }
    const t = setTimeout(async () => setDup(await checkProductDuplicate({ name: q, fnsku: draft.fnsku, asin: draft.asin })), 300);
    return () => clearTimeout(t);
  }, [creating, q, draft.fnsku, draft.asin]);

  useEffect(() => {
    const t = setTimeout(() => start(async () => setHits(await searchProducts(q))), 250);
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

  async function create() {
    setErr(null);
    if (dup?.message) { setErr(dup.message); return; }
    // PRD-10: say first that this creates a catalogue product, with its CAE ID
    if (!confirm(createNotice(q, await nextCaeCode()))) return;
    const res = await createProduct({ name: q, company, ...draft });
    if (res.error) setErr(res.error);
    else if (res.product) { pick(res.product); setCreating(false); setDraft(blankDraft); }
  }

  return (
    <div className="space-y-2">
      <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing: product name, parent, CAE ID, FNSKU or ASIN…" />
      {sorted.length > 0 && <p className="text-xs font-medium text-slate-600 dark:text-slate-300">Already created: pick one, or add a new product below if yours isn&apos;t here</p>}
      {sorted.length > 0 && (
        <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {sorted.map((p) => {
            const l = p.listings.find((x) => x.company_code === company);
            return (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p)} className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800">
                  <div className="text-sm">{p.cae_code && <span className="mr-1 tabular-nums text-xs text-slate-500">{p.cae_code}</span>}{p.parent_name && <span className="text-xs text-slate-500">{p.parent_name} · </span>}{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {l ? `${company} · ${l.fnsku ?? l.channel}` : `not yet listed for ${company}`}
                    {p.last && ` · last ${money(p.last.unit_price, p.last.currency)} + ${money(p.last.courier_per_unit, p.last.currency)} courier`}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.trim().length >= 3 && !creating && (
        <button type="button" className="btn-ghost text-indigo-600" onClick={() => setCreating(true)}>+ Create “{q.trim()}” as a new catalogue product</button>
      )}
      {creating && (
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-dashed border-slate-300 p-3 sm:grid-cols-4 dark:border-slate-700">
          {/* PRD-16: cost and courier per unit are required to create a product */}
          <label className="sm:col-span-2"><span className="label text-xs">Product cost per unit *</span>
            <div className="flex gap-1"><input className="input text-right" inputMode="decimal" value={draft.productCost} onChange={(e) => setDraft({ ...draft, productCost: e.target.value })} aria-label="Product cost per unit" />
              <select className="input w-28" value={draft.productCurrency} onChange={(e) => setDraft({ ...draft, productCurrency: e.target.value })} aria-label="Product cost currency">
                {COST_CURRENCIES.map((x) => <option key={x} value={x}>{CURRENCY_LABEL[x]}</option>)}</select></div></label>
          <label className="sm:col-span-2"><span className="label text-xs">Courier per unit *</span>
            <div className="flex gap-1"><input className="input text-right" inputMode="decimal" value={draft.courierCost} onChange={(e) => setDraft({ ...draft, courierCost: e.target.value })} aria-label="Courier per unit" />
              <select className="input w-28" value={draft.courierCurrency} onChange={(e) => setDraft({ ...draft, courierCurrency: e.target.value })} aria-label="Courier currency">
                {COST_CURRENCIES.map((x) => <option key={x} value={x}>{CURRENCY_LABEL[x]}</option>)}</select></div></label>
          <input className="input" placeholder="FNSKU (optional)" value={draft.fnsku} onChange={(e) => setDraft({ ...draft, fnsku: e.target.value })} />
          <input className="input" placeholder="ASIN (optional)" value={draft.asin} onChange={(e) => setDraft({ ...draft, asin: e.target.value })} />
          <select className="input" value={draft.channel} onChange={(e) => setDraft({ ...draft, channel: e.target.value })}>
            {['FBA', 'FBM', 'EBAY', 'ONBUY', 'SHOPIFY'].map((c) => <option key={c}>{c}</option>)}
          </select>
          <div className="flex gap-2"><button type="button" className="btn" onClick={create} disabled={!!dup?.exact}>Add</button><button type="button" className="btn-ghost" onClick={() => setCreating(false)}>Cancel</button></div>
          {dup?.message && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 sm:col-span-4 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <span>{dup.message}</span>
              {dup.product && <button type="button" className="btn-ghost border border-amber-400" onClick={() => { pick(dup.product!); setCreating(false); }}>Use this one</button>}
            </div>
          )}
          {!dup?.exact && (dup?.similar.length ?? 0) > 0 && (
            <p className="text-xs text-slate-600 sm:col-span-4 dark:text-slate-300">Similar products already created: {dup!.similar.map((x) => x.name).join(' · ')}. Add only if this is a different product.</p>
          )}
          {err && err !== dup?.message && <p className="text-sm text-red-600 sm:col-span-4">{err}</p>}
        </div>
      )}
    </div>
  );
}
