'use server';
import { parseUnitCosts } from '@/lib/productCost';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { duplicateMessage, findDuplicates } from '@/lib/duplicates';
import { validateWeight } from '@/lib/supplier';
import { boxDestination, catalogueCost } from '@/lib/purchaseEntry';

export interface ProductHit {
  id: number;
  name: string;
  parent_name?: string | null;
  cae_code?: string;
  agreed_courier_per_unit: number | null;
  agreed_courier_currency: string;
  agreed_unit_price: number | null;       // PUR-16: the catalogue's figures, used (locked) on a purchase
  agreed_price_currency: string;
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
  const select = 'id, name, parent_name, cae_code, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency, listings(id, company_code, channel, fnsku, asin, sku)';
  const safe = term.replace(/[%,()"\\]/g, ' ');

  const [byName, byCode] = await Promise.all([
    supabase.from('products').select(select).eq('active', true).eq('category', 'stock').is('variant_of', null).or(`name.ilike.%${safe}%,parent_name.ilike.%${safe}%,cae_code.ilike.%${safe}%`).order('name').limit(200),   // PRD-15: parent and CAE ID too
    supabase.from('listings').select('product_id').or(`fnsku.ilike."${safe}%",asin.ilike."${safe}%"`).limit(20),
  ]);
  const ids = new Set((byName.data ?? []).map((p: any) => p.id));
  const extraIds = (byCode.data ?? []).map((l: any) => l.product_id).filter((id: number) => !ids.has(id));
  // PRD-25 AC1: a purchase is of the parent product (the single unit): a variant's FNSKU or ASIN finds its parent
  const coded = extraIds.length ? (await supabase.from('products').select('id, variant_of').in('id', extraIds)).data ?? [] : [];
  const wanted = [...new Set(coded.map((p: any) => (p.variant_of ?? p.id) as number))].filter((id) => !ids.has(id));
  const extra = wanted.length ? (await supabase.from('products').select(select).is('variant_of', null).in('id', wanted)).data ?? [] : [];
  // names starting with what was typed come first, then names containing it (PRD-09)
  const t = term.toLowerCase();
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
  lines: { productId: number; listingId: number | null; description: string; qty: number; unitPrice: number | null; courierPerUnit: number; remarks: string; increaseReason?: string }[];
  invoiceFile?: { path: string; name: string; type: string; size: number } | null;
}

export async function savePurchase(input: PurchaseInput) {
  const supabase = await createClient();
  if (!input.lines.length) return { error: 'Add at least one product.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)) return { error: 'Enter the invoice date.' };
  input.month = `${input.invoiceDate.slice(0, 7)}-01`; // INV-01: filed in the invoice's month
  if (input.lines.some((l) => !(l.qty > 0))) return { error: 'Every line needs a quantity.' };
  // PUR-16 AC2: price and courier per unit are taken from the Products catalogue here, whatever the browser sent
  const { data: cat } = await supabase.from('products').select('id, name, variant_of, agreed_unit_price, agreed_price_currency, agreed_courier_per_unit, agreed_courier_currency')
    .in('id', [...new Set(input.lines.map((l) => l.productId))]);
  const byId = new Map((cat ?? []).map((p: any) => [p.id, p]));
  for (const l of input.lines) {
    const p = byId.get(l.productId);
    if (!p) return { error: `${l.description}: not in the Products catalogue.` };
    if (p.variant_of != null) return { error: `${p.name} is a variant: buy its parent product (the single unit).` };   // PRD-25 AC1
    const c = catalogueCost(p, input.currency);
    if ('error' in c) return { error: `${p.name}: ${c.error}` };
    l.unitPrice = c.unitPrice; l.courierPerUnit = c.courierPerUnit;
  }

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

  const { error } = await supabase.from('purchase_lines').insert(input.lines.map((l) => ({
    period_month: input.month, shipment_id: shipmentId, product_id: l.productId, listing_id: l.listingId,
    company_code: input.company, vendor_id: input.vendorId, description: l.description, qty: l.qty,
    unit_price: l.unitPrice, currency: input.currency, courier_per_unit: l.courierPerUnit || 0,
    invoice_no: input.invoiceNo.trim() || null, invoice_date: input.invoiceDate || null, remarks: l.remarks || null,
    increase_reason: l.increaseReason?.trim() || null,   // SUP-04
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

// PUR-16 AC2: price, courier per unit and currency come from the catalogue and are not edited on a line
const LINE_FIELDS = ['qty', 'invoice_no', 'invoice_date', 'defective_qty', 'short_qty',
  'checked_by', 'remarks', 'remarks_2', 'company_code', 'vendor_id', 'amazon_case_id', 'reimbursement_id', 'reimbursed_gbp', 'increase_reason'] as const;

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
