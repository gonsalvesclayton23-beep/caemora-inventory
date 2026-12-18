'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getProfile, isStaff, isSuperAdmin } from '@/lib/auth';
import { adminClient, syncTracking } from '@/lib/tracking-sync';
import { syncAmazon } from '@/lib/amazon-sync';
import { checkFbaId } from '@/lib/amazon';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { shortFromReceived } from '@/lib/cases';
import { validateWeight } from '@/lib/supplier';

const STATUSES = ['in_transit', 'received', 'received_partial', 'lost', 'cancelled', 'closed'];   // SHP-11: closed

/** Saves the box's receipt details and, per product in it, the units sent, received and defective (PUR-06 per box; SHP-08). */
export async function saveShipment(_: unknown, form: FormData): Promise<Result> {
  const supabase = await createClient();
  const id = Number(form.get('id'));
  const s = (k: string) => { const v = String(form.get(k) ?? '').trim(); return v === '' ? null : v; };
  const num = (k: string) => Number(form.get(k) || 0);

  const items = [];
  for (const itemId of form.getAll('item_id').map(Number)) {
    const qty = form.has(`qty_${itemId}`) ? num(`qty_${itemId}`) : null;
    const sent = qty ?? num(`sent_${itemId}`);
    const remove = form.get(`remove_${itemId}`) === 'on';
    // SHP-08: "received" is what arrived (defective included); short = sent − received
    const raw = String(form.get(`received_${itemId}`) ?? '').trim();
    const got = shortFromReceived(sent, raw === '' ? sent : Number(raw));
    if ('error' in got && !remove && qty !== 0) return { error: `${String(form.get(`name_${itemId}`) ?? 'A product')}: ${got.error}` };
    items.push({
      id: itemId, lineId: Number(form.get(`line_${itemId}`)), qty, remove,
      defective_qty: num(`defective_${itemId}`), short_qty: 'short' in got ? got.short : 0, remarks: s(`remarks_${itemId}`),
    });
  }
  if (items.some((i) => i.defective_qty < 0 || (i.qty != null && i.qty < 0))) return { error: 'Quantities cannot be negative.' };

  // contents first (allowed while In transit), then the box's status
  for (const i of items) {
    if (i.remove || i.qty === 0) {
      const { error } = await supabase.from('shipment_items').delete().eq('id', i.id).eq('shipment_id', id);
      if (error) return { error: friendlyError(error) };
      continue;
    }
    const patch: Record<string, number> = { defective_qty: i.defective_qty, short_qty: i.short_qty };
    if (i.qty != null) patch.qty = i.qty;
    const { error } = await supabase.from('shipment_items').update(patch).eq('id', i.id).eq('shipment_id', id);
    if (error) return { error: friendlyError(error) };
    // receipt remarks stay on the purchase line, as before (the "no remark" flag reads them there)
    const { error: e2 } = await supabase.from('purchase_lines').update({ remarks: i.remarks }).eq('id', i.lineId);
    if (e2) return { error: friendlyError(e2) };
  }

  let status = s('status') ?? 'in_transit';
  if (!STATUSES.includes(status)) return { error: 'Unknown status.' };
  const kept = items.filter((i) => !i.remove && i.qty !== 0);
  if (status === 'received' && kept.some((i) => i.defective_qty + i.short_qty > 0)) status = 'received_partial';
  const receivedOn = s('received_on') ?? (status.startsWith('received') ? new Date().toISOString().slice(0, 10) : null);

  // SUP-01: the box's weight (kg); can be filled in or corrected later, never blanked once entered
  const rawWeight = s('weight_kg');
  let weight: number | undefined;
  if (rawWeight != null) { const w = validateWeight(rawWeight); if ('error' in w) return { error: w.error }; weight = w.kg; }
  const patch: Record<string, unknown> = {
    ...(weight != null ? { weight_kg: weight } : {}),
    status, received_on: receivedOn, received_by: s('received_by'), tracking_no: s('tracking_no'), courier: s('courier'), notes: s('notes'),
  };
  // SHP-08: where the box went (only an admin sees this field; the database also refuses anyone else)
  const destination = s('destination');
  if (destination === 'amazon' || destination === 'home') patch.destination = destination;
  // SHP-17: the Amazon shipment ID can be added or corrected on the box; Amazon is then asked about it afresh (SHP-06)
  let amazonChanged = false;
  if (form.has('amazon_shipment_id')) {
    const fba = checkFbaId(s('amazon_shipment_id'));
    if ('error' in fba) return { error: fba.error };
    const { data: cur } = await supabase.from('shipments').select('amazon_shipment_id, box_no, company_code').eq('id', id).maybeSingle();
    if (cur && (cur.amazon_shipment_id ?? null) !== fba.id) {
      // AC5: once entered, only the super admin changes it (the database refuses anyone else too)
      const me = await getProfile();
      if (cur.amazon_shipment_id && !(me && isSuperAdmin(me))) return { error: `Only the super admin can change the Amazon shipment ID once it is entered (it is ${cur.amazon_shipment_id}).` };
      if (fba.id) {
        const { data: others } = await supabase.from('shipments').select('id, box_no, company_code').eq('amazon_shipment_id', fba.id).neq('id', id);
        if (others?.some((o) => o.company_code !== cur.company_code)) return { error: `${fba.id} belongs to another company's boxes: an Amazon shipment is in one Seller Central account.` };
        if (others?.some((o) => (o.box_no ?? null) === (cur.box_no ?? null))) return { error: `Another box is already ${fba.id}${cur.box_no ? ` box ${cur.box_no}` : ''}.` };
      }
      patch.amazon_shipment_id = fba.id;
      amazonChanged = !!fba.id;
    }
  }
  const { error } = await supabase.from('shipments').update(patch).eq('id', id);
  if (error) return { error: friendlyError(error) };
  // SHP-15 AC1: a box with a tracking number starts (or keeps) being tracked
  if (patch.tracking_no) after(() => syncTracking(adminClient(), [id]).then(() => undefined));
  if (amazonChanged) after(() => syncAmazon(adminClient(), [id]).then(() => undefined));

  revalidatePath('/shipments');
  revalidatePath(`/shipments/${id}`);
  revalidatePath('/');
  return { ok: true, status };
}

/** PUR-06: put the ticked lines (with how many units of each) into a new or existing box. */
export async function putInBox(input: {
  lines: { lineId: number; qty: number }[];
  shipmentId: number | null;
  newBox: { company_code: string; box_no: string; amazon_shipment_id: string; tracking_no: string; courier: string; created_on: string; channel: string; weight_kg: string } | null;
}): Promise<Result & { shipmentId?: number }> {
  const supabase = await createClient();
  const lines = input.lines.filter((l) => l.qty > 0);
  if (!lines.length) return { error: 'Tick at least one line and give it a quantity.' };
  if (!input.shipmentId && !input.newBox?.company_code) return { error: 'Choose the company for the new box.' };
  // SUP-01 AC1 / PUR-14: a new box's weight is optional, but checked when given
  if (!input.shipmentId) { const w = validateWeight(input.newBox?.weight_kg, { optional: true }); if ('error' in w) return { error: w.error }; input.newBox!.weight_kg = w.kg == null ? '' : String(w.kg); }
  const { data, error } = await supabase.rpc('put_in_box', {
    p_lines: lines.map((l) => ({ line_id: l.lineId, qty: l.qty })),
    p_shipment: input.shipmentId,
    p_new: input.newBox,
  });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/shipments');
  revalidatePath('/purchases');
  return { ok: true, shipmentId: Number(data) };
}

/** SHP-06: create a shipment on its own, before any purchase is entered into it. */
export async function createShipment(_: unknown, form: FormData): Promise<Result> {
  const supabase = await createClient();
  const s = (k: string) => { const v = String(form.get(k) ?? '').trim(); return v === '' ? null : v; };
  const company = s('company_code');
  const month = s('period_month');
  if (!company) return { error: 'Choose a company.' };
  if (!month) return { error: 'Choose a month.' };
  const amazonId = s('amazon_shipment_id')?.toUpperCase() ?? null;
  const boxNo = s('box_no');
  if (!amazonId && !boxNo && !s('tracking_no')) return { error: 'Enter at least a box no., Amazon shipment ID or tracking no.' };
  // SUP-01 AC1 / PUR-14: the box's weight, from the courier's waybill (optional)
  const weight = validateWeight(s('weight_kg'), { optional: true });
  if ('error' in weight) return { error: weight.error };

  // AC3: the same Amazon shipment and box must not be created twice
  if (amazonId) {
    let q = supabase.from('shipments').select('id').eq('amazon_shipment_id', amazonId).limit(1);
    q = boxNo ? q.eq('box_no', boxNo) : q.is('box_no', null);
    const { data: existing } = await q;
    if (existing?.length) {
      return { error: `Shipment ${amazonId}${boxNo ? ` box ${boxNo}` : ''} already exists.`, status: `existing:${existing[0].id}` };
    }
  }

  const { data, error } = await supabase.from('shipments').insert({
    period_month: month, company_code: company, channel: s('channel') ?? (amazonId ? 'FBA' : 'FBM'),
    box_no: boxNo, amazon_shipment_id: amazonId, tracking_no: s('tracking_no'), courier: s('courier'),
    created_on: s('created_on'), notes: s('notes'), status: 'in_transit', weight_kg: weight.kg,
  }).select('id').single();
  if (error) return { error: friendlyError(error) };
  // SHP-15 AC1: tracking starts as soon as a box is created with a tracking number
  if (s('tracking_no')) after(() => syncTracking(adminClient(), [data.id]).then(() => undefined));
  revalidatePath('/shipments');
  redirect(`/shipments/${data.id}?created=1`);
}

/** SUP-03 AC1: the courier's own bill, uploaded (file first, from the browser) against the boxes it covers. */
export async function addCourierInvoice(input: {
  boxes: number[]; vendorId: number | null; courier: string; invoiceNo: string; invoiceDate: string; amount: string; currency: 'INR' | 'GBP';
  file: { path: string; name: string } | null; notes: string;
}): Promise<Result> {
  const supabase = await createClient();
  const amount = Number(input.amount);
  if (!input.boxes.length) return { error: 'Tick at least one box this bill covers.' };
  if (!input.invoiceNo.trim()) return { error: 'Enter the courier invoice number.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate)) return { error: 'Enter the invoice date.' };
  if (!(amount > 0)) return { error: 'Enter the amount on the bill.' };
  if (!input.file) return { error: 'Attach the courier invoice (PDF or photo).' };
  const { data, error } = await supabase.from('courier_invoices').insert({
    vendor_id: input.vendorId, courier: input.courier.trim() || null, invoice_no: input.invoiceNo.trim(), invoice_date: input.invoiceDate,
    amount, currency: input.currency, storage_path: input.file.path, file_name: input.file.name, notes: input.notes.trim() || null,
  }).select('id').single();
  if (error) return { error: friendlyError(error) };
  const { error: e2 } = await supabase.from('courier_invoice_boxes').insert(input.boxes.map((b) => ({ invoice_id: data.id, shipment_id: b })));
  if (e2) return { error: friendlyError(e2) };
  for (const b of input.boxes) revalidatePath(`/shipments/${b}`);
  revalidatePath('/shipments');
  revalidatePath('/suppliers/checks');
  return { ok: true, status: `Courier invoice ${input.invoiceNo.trim()} saved for ${input.boxes.length} box${input.boxes.length === 1 ? '' : 'es'}.` };
}

// ---------------------------------------------------------------- SHP-09: deleting a box needs the super admin's approval
/** Ask for a box to be deleted, with a reason (the super admin's own request deletes it straight away). */
export async function requestBoxDeletion(shipmentId: number, reason: string): Promise<Result & { deleted?: boolean }> {
  const supabase = await createClient();
  if (!reason.trim()) return { error: 'Give a reason for deleting this box.' };
  const { data, error } = await supabase.rpc('request_shipment_deletion', { p_shipment: shipmentId, p_reason: reason });
  if (error) return { error: friendlyError(error) };
  const { data: req } = await supabase.from('shipment_deletion_requests').select('status').eq('id', Number(data)).maybeSingle();
  revalidatePath('/shipments');
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath('/issues');
  if (req?.status === 'approved') return { ok: true, deleted: true, status: 'Box deleted.' };
  return { ok: true, status: 'Sent to the super admin for approval.' };
}

/** The super admin approves (the box is deleted) or rejects a request. */
export async function decideBoxDeletion(requestId: number, approve: boolean, note: string, shipmentId: number): Promise<Result & { deleted?: boolean }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('decide_shipment_deletion', { p_request: requestId, p_approve: approve, p_note: note || null });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/shipments');
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath('/issues');
  return { ok: true, deleted: approve, status: approve ? 'Box deleted.' : 'Request rejected: the box stays.' };
}

/** The person who asked (or an admin) withdraws a request that is still waiting. */
export async function cancelBoxDeletion(requestId: number, shipmentId: number): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('cancel_shipment_deletion', { p_request: requestId });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/shipments');
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath('/issues');
  return { ok: true, status: 'Request withdrawn.' };
}

/** SHP-15 AC2: the Refresh button on a box: ask the carrier now. */
export async function refreshTracking(shipmentId: number): Promise<Result> {
  const me = await getProfile();
  if (!me || !isStaff(me)) return { error: 'Only admins and the India team can refresh tracking.' };
  const r = await syncTracking(adminClient(), [shipmentId]);
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath('/shipments');
  return r.error ? { error: `Couldn't get tracking: ${r.error}` } : { ok: true, status: 'Updated.' };
}

/** SHP-06 AC1: "Check Amazon now" on a box: ask Seller Central at once. */
export async function refreshAmazon(shipmentId: number): Promise<Result> {
  const me = await getProfile();
  if (!me || !isStaff(me)) return { error: 'Only admins and the India team can check Amazon.' };
  const r = await syncAmazon(adminClient(), [shipmentId]);
  revalidatePath(`/shipments/${shipmentId}`);
  revalidatePath('/shipments');
  return r.error ? { error: `Couldn't get Amazon's status: ${r.error}` } : { ok: true, status: 'Updated.' };
}
