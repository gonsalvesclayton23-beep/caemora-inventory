'use server';
import { parseUnitCosts } from '@/lib/productCost';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { duplicateMessage, findDuplicates } from '@/lib/duplicates';
import { validateWeight } from '@/lib/supplier';
import { boxDestination, offCatalogue, purchaseProblems } from '@/lib/purchaseEntry';

export interface ProductHit {
  id: number;
  name: string;
  parent_name?: string | null;
  cae_code?: string;
  agreed_courier_per_unit: number | null;
  agreed_courier_currency: string;
  agreed_unit_price: number | null;       // PUR-16: the catalogue's figures, filled in on a purchase (PUR-22: typed over with a reason)
  agreed_price_currency: string;
  variant_of?: number | null;             // PUR-21: a variant is bought as itself
  variant_label?: string | null;
  listings: { id: number; company_code: string; channel: string; fnsku: string | null; asin: string | null; sku: string | null }[];
  last: { unit_price: number | null; courier_per_unit: number; currency: 'INR' | 'GBP'; period_month: string } | null;
  /** SUP-04: each supplier's last stock line for the product (vendor id → line) */
  lastByVendor?: Record<number, { unit_price: number | null; courier_per_unit: number; currency: 'INR' | 'GBP'; period_month: string; invoice_no: string | null }>;
}

/** Search by name, FNSKU or ASIN. Returns the rate card and the last purchase of each product. */
export async function searchProducts(q: string): Promise<ProductHit[]> {
  const term = q.trim();
  if (term.length < 1) return [];   // PRD-09: from the first letter
  const supabase = await createClient();
  const select = 'id, name, parent_name, cae_code, variant_of, variant_label, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, listings(id, company_code, channel, fnsku, asin, sku)';
  const safe = term.replace(/[%,()"\\]/g, ' ');

  const [byName, byCode] = await Promise.all([
    supabase.from('products').select(select).eq('active', true).eq('category', 'stock').or(`name.ilike.%${safe}%,parent_name.ilike.%${safe}%,cae_code.ilike.%${safe}%`).order('name').limit(200),   // PRD-15: parent and CAE ID too
    supabase.from('listings').select('product_id').or(`fnsku.ilike."${safe}%",asin.ilike."${safe}%"`).limit(20),
  ]);
  const ids = new Set((byName.data ?? []).map((p: any) => p.id));
  const extraIds = (byCode.data ?? []).map((l: any) => l.product_id).filter((id: number) => !ids.has(id));
  // PUR-21 AC1 (was PRD-25 AC1, which found the parent): a variant's FNSKU or ASIN finds the variant itself
  const wanted = [...new Set(extraIds as number[])];
  const extra = wanted.length ? (await supabase.from('products').select(select).eq('active', true).eq('category', 'stock').in('id', wanted)).data ?? [] : [];
  // names starting with what was typed come first, then names containing it (PRD-09)
  const t = term.toLowerCase();
  const parentIds = [...new Set([...(byName.data ?? []), ...extra].map((p: any) => p.variant_of).filter((x: number | null) => x != null))];
  const parents = new Map(parentIds.length ? ((await supabase.from('products').select('id, name').in('id', parentIds)).data ?? []).map((p: any) => [p.id, p.name]) : []);
  for (const p of [...(byName.data ?? []), ...extra] as any[]) if (p.variant_of != null) p.parent_name = parents.get(p.variant_of) ?? p.parent_name;
  const named = ((byName.data ?? []) as any[]).sort((a, b) => Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)));
  const products = [...extra, ...named] as any[];
  if (!products.length) return [];

  const { data: recent } = await supabase.from('purchase_lines')
    .select('product_id, vendor_id, unit_price, courier_per_unit, currency, period_month, invoice_no, category')
    .in('product_id', products.map((p) => p.id))
    .order('period_month', { ascending: false }).order('id', { ascending: false }).limit(300);
  const last = new Map<number, any>();
  const byVendor = new Map<number, Record<number, any>>();
  for (const r of recent ?? []) {
    if (!last.has(r.product_id)) last.set(r.product_id, r);
    const v = byVendor.get(r.product_id) ?? byVendor.set(r.product_id, {}).get(r.product_id)!;
    if (r.category === 'stock' && !v[r.vendor_id]) v[r.vendor_id] = r;
  }

  return products.slice(0, 20).map((p) => ({ ...p, last: last.get(p.id) ?? null, lastByVendor: byVendor.get(p.id) ?? {} }));
}

/** PRD-08: is this new product already created? Exact duplicates come back with the product, ready to use. */
export async function checkProductDuplicate(input: { name: string; fnsku?: string; asin?: string }) {
  if ((input.name ?? '').trim().length < 3 && !input.fnsku && !input.asin) return { exact: null, message: null, product: null, similar: [] };
  const supabase = await createClient();
  const { data } = await supabase.from('products').select('id, name, listings(fnsku, asin)').limit(10000);
  const existing = (data ?? []).map((p: any) => ({ id: p.id, name: p.name, asins: p.listings.map((l: any) => l.asin), fnskus: p.listings.map((l: any) => l.fnsku) }));
  const d = findDuplicates({ name: input.name, fnsku: input.fnsku, asin: input.asin }, existing);
  let product: ProductHit | null = null;
  if (d.exact) {
    const hits = await searchProducts(d.exact.name);
    product = hits.find((h) => h.id === d.exact!.id) ?? null;
  }
  return { exact: d.exact, message: d.exact ? duplicateMessage(d.exact) : null, product, similar: d.similar };
}

export async function createProduct(input: { name: string; company: string; fnsku?: string; asin?: string; channel: string;
  productCost?: string; productCurrency?: string; courierCost?: string; courierCurrency?: string }) {
  const supabase = await createClient();
  const name = input.name.trim();
  if (!name) return { error: 'Enter a product name.' };
  // PRD-16 AC2: a product can't be created without its cost and courier per unit
  const parsed = parseUnitCosts(input);
  if ('error' in parsed) return { error: parsed.error };
  // PRD-08: refuse a product that already exists before creating anything (the database also refuses it)
  const dup = await checkProductDuplicate({ name, fnsku: input.fnsku, asin: input.asin });
  if (dup.message) return { error: dup.message };
  const { data: product, error } = await supabase.from('products').insert({ name, ...parsed.costs }).select('id, name, cae_code').single();
  if (error) return { error: friendlyError(error) };
  const fnsku = input.fnsku?.trim().toUpperCase() || null;
  const { data: listing, error: e2 } = await supabase.from('listings').insert({
    product_id: product.id, company_code: input.company, channel: input.channel, fnsku, asin: input.asin?.trim().toUpperCase() || null,
  }).select('id, company_code, channel, fnsku, asin').single();
  if (e2) return { error: friendlyError(e2) };
  revalidatePath('/margins');   // MRG-29: a new product shows on Product margins straight away
  return { product: { ...product, agreed_courier_per_unit: parsed.costs.agreed_courier_per_unit, agreed_courier_currency: parsed.costs.agreed_courier_currency, listings: [listing], last: null } as ProductHit };
}

export interface PurchaseInput {
  month: string;
  company: string;
  vendorId: number;
  currency: 'INR' | 'GBP';
  invoiceNo: string;
  invoiceDate: string;
  shipment: { mode: 'none' } | { mode: 'existing'; id: number } |
    { mode: 'new'; boxNo: string; amazonShipmentId: string; trackingNo: string; courier: string; createdOn: string; weightKg: string; destination: string; address?: string };
  lines: { productId: number; listingId: number | null; description: string; qty: number; unitPrice: number | null; courierPerUnit: number; remarks: string; increaseReason?: string;
    catalogueReason?: string }[];   // PUR-22: why the price or courier isn't the catalogue's
  invoiceFile?: { path: string; name: string; type: string; size: number } | null;
}

export async function savePurchase(input: PurchaseInput) {
  const supabase = await createClient();
  // PUR-22: the price and courier typed are kept; one that isn't the catalogue's agreed figure needs a reason (and is flagged)
  const { data: cat } = await supabase.from('products').select('id, name, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency')
    .in('id', [...new Set(input.lines.map((l) => l.productId))]);
  const byId = new Map((cat ?? []).map((p: any) => [p.id, p]));
  const offBy = new Map<number, string | null>();
  input.lines.forEach((l, i) => { const p = byId.get(l.productId); offBy.set(i, p ? offCatalogue(p, input.currency, l.unitPrice, l.courierPerUnit ?? 0) : null); });
  // PUR-24: every problem at once
  const problems = [
    ...input.lines.filter((l) => !byId.has(l.productId)).map((l) => `${l.description}: not in the Products catalogue.`),
    ...purchaseProblems({
      invoiceDate: input.invoiceDate, newBox: input.shipment.mode === 'new',
      destination: input.shipment.mode === 'new' ? input.shipment.destination : '', amazonShipmentId: input.shipment.mode === 'new' ? input.shipment.amazonShipmentId : '',
      lines: input.lines.map((l, i) => ({ name: byId.get(l.productId)?.name ?? l.description, qty: l.qty, price: l.unitPrice, courier: l.courierPerUnit ?? 0,
        off: offBy.get(i) ?? null, reason: l.catalogueReason ?? '', increase: null, increaseReason: '' })),
    }),
  ];
  if (input.shipment.mode === 'new') { const w = validateWeight(input.shipment.weightKg, { optional: true }); if ('error' in w) problems.push(w.error); }
  if (problems.length) return { error: problems.join(' '), errors: problems };
  input.month = `${input.invoiceDate.slice(0, 7)}-01`; // INV-01: filed in the invoice's month

  let shipmentId: number | null = null;
  if (input.shipment.mode === 'existing') shipmentId = input.shipment.id;
  if (input.shipment.mode === 'new') {
    const s = input.shipment;
    const w = validateWeight(s.weightKg, { optional: true });   // PUR-14: weight optional (checked when given)
    if ('error' in w) return { error: w.error };
    const sent = /^\d{4}-\d{2}-\d{2}$/.test(s.createdOn) ? s.createdOn : null;   // PUR-14: date sent optional
    const d = boxDestination({ destination: s.destination, amazonShipmentId: s.amazonShipmentId });   // PUR-13: FBA (needs the ID) or FBM (home)
    if ('error' in d) return { error: d.error };
    const { data, error } = await supabase.from('shipments').insert({
      period_month: input.month, company_code: input.company, box_no: s.boxNo || null,
      amazon_shipment_id: d.amazonShipmentId, tracking_no: s.trackingNo.trim() || null,
      courier: s.courier || null, created_on: sent, weight_kg: w.kg,
      channel: d.channel, destination: d.destination, status: 'in_transit',
    }).select('id').single();
    if (error) return { error: friendlyError(error) };
    shipmentId = data.id;
  }

  const { error } = await supabase.from('purchase_lines').insert(input.lines.map((l, i) => ({ off: offBy.get(i), l })).map(({ off, l }) => ({
    period_month: input.month, shipment_id: shipmentId, product_id: l.productId, listing_id: l.listingId,
    company_code: input.company, vendor_id: input.vendorId, description: l.description, qty: l.qty,
    unit_price: l.unitPrice, currency: input.currency, courier_per_unit: l.courierPerUnit || 0,
    invoice_no: input.invoiceNo.trim() || null, invoice_date: input.invoiceDate || null, remarks: l.remarks || null,
    increase_reason: l.increaseReason?.trim() || null,   // SUP-04
    catalogue_reason: off ? l.catalogueReason?.trim() || null : null,   // PUR-22
  })));
  if (error) {
    // SHP-09: only the empty box just made here is removed (the database refuses anything else)
    if (input.shipment.mode === 'new' && shipmentId) await supabase.rpc('discard_new_shipment', { p_id: shipmentId });
    return { error: friendlyError(error) };
  }
  if (input.invoiceFile) {
    const f = input.invoiceFile;
    await supabase.from('invoice_files').insert({
      company_code: input.company, vendor_id: input.vendorId, invoice_no: input.invoiceNo.trim() || null, invoice_date: input.invoiceDate,
      storage_path: f.path, file_name: f.name, content_type: f.type, size_bytes: f.size,
    });
  }
  revalidatePath('/purchases');
  revalidatePath('/shipments');
  revalidatePath('/');
  // PUR-18 AC1: back on Purchases, the new purchase at the top (its box opens from there; was PUR-09 AC3: open the box)
  redirect(`/purchases?month=${input.month}&saved=${input.lines.length}`);
}

// PUR-16 AC2 / PUR-19: price, courier per unit and currency are not edited on a saved line (PUR-22: its reason can be)
const LINE_FIELDS = ['qty', 'invoice_no', 'invoice_date', 'defective_qty', 'short_qty',
  'checked_by', 'remarks', 'remarks_2', 'company_code', 'vendor_id', 'amazon_case_id', 'reimbursement_id', 'reimbursed_gbp', 'increase_reason', 'catalogue_reason'] as const;

export async function updateLine(_: unknown, form: FormData): Promise<Result> {
  const supabase = await createClient();
  const id = Number(form.get('id'));
  const patch: Record<string, unknown> = {};
  for (const f of LINE_FIELDS) {
    if (!form.has(f)) continue;
    const raw = String(form.get(f) ?? '').trim();
    patch[f] = raw === '' ? null : ['qty', 'unit_price', 'courier_per_unit', 'defective_qty', 'short_qty', 'vendor_id', 'reimbursed_gbp'].includes(f) ? Number(raw) : raw;
  }
  for (const f of ['courier_per_unit', 'defective_qty', 'short_qty'] as const) if (patch[f] == null && f in patch) patch[f] = 0;
  const reason = String(form.get('reason') ?? '').trim();

  const { error } = reason
    ? await supabase.rpc('edit_with_reason', { p_table: 'purchase_lines', p_id: id, p_patch: patch, p_reason: reason })
    : await supabase.from('purchase_lines').update(patch).eq('id', id);
  if (error) return { error: friendlyError(error) };
  revalidatePath('/purchases');
  revalidatePath(`/purchases/${id}`);
  return { ok: true };
}

export async function deleteLine(_: unknown, form: FormData): Promise<Result> {
  const supabase = await createClient();
  const id = Number(form.get('id'));
  const reason = String(form.get('reason') ?? '').trim();
  const { error } = await supabase.rpc('delete_with_reason', { p_table: 'purchase_lines', p_id: id, p_reason: reason || 'Deleted' });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/purchases');
  redirect('/purchases');
}

/** PUR-12 AC2: change the supplier of a box's products after the purchase was saved (each line can also be changed on its own page). */
export async function changeBoxSupplier(_: unknown, form: FormData): Promise<Result> {
  const vendorId = Number(form.get('vendor_id'));
  const ids = String(form.get('line_ids') ?? '').split(',').map(Number).filter((x) => x > 0);
  if (!vendorId) return { error: 'Choose the supplier.' };
  if (!ids.length) return { error: 'Nothing to change.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('purchase_lines').update({ vendor_id: vendorId }).in('id', ids).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'You do not have permission to do that.' };
  revalidatePath('/purchases');
  revalidatePath('/shipments');
  return { ok: true, status: `Supplier changed on ${data.length} line${data.length === 1 ? '' : 's'}.` };
}
