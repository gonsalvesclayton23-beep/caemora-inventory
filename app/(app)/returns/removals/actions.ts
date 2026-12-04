'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { cleanTracking, validateRemovalLine } from '@/lib/returns';

const say = (e: { message?: string } | null) => (e?.message && !/row-level|permission/i.test(e.message) ? e.message : friendlyError(e) ?? 'Could not save.');
const done = (id?: number) => { revalidatePath('/returns', 'layout'); if (id) revalidatePath(`/returns/removals/${id}`); revalidatePath('/losses', 'layout'); revalidatePath('/issues'); };

export interface RemovalLineInput { id?: number; product_id: number | null; fnsku: string; asin: string; requested: string; cancelled: string; disposed: string; disposition: string; loss_reason: string; liquidation_gbp: string }
export interface RemovalOrderInput { id?: number; company: string; removal_order_id: string; order_type: string; requested_on: string; notes: string; lines: RemovalLineInput[] }

/** RET-06 AC1/AC2: a removal order and its products (chosen from the catalogue, PRD-10). Disposed units become losses in the database. */
export async function saveRemovalOrder(input: RemovalOrderInput): Promise<Result> {
  if (!input.company) return { error: 'Choose the company.' };
  if (!input.removal_order_id.trim()) return { error: 'Enter the removal order ID.' };
  if (!['return', 'disposal', 'liquidation'].includes(input.order_type)) return { error: 'Choose the order type.' };
  if (!input.lines.length) return { error: 'Add at least one product.' };
  for (const [i, l] of input.lines.entries()) {
    if (!l.product_id) return { error: `Product ${i + 1}: choose the product from the catalogue.` };
    const err = validateRemovalLine(l);
    if (err) return { error: `Product ${i + 1}: ${err}` };
    if (l.liquidation_gbp.trim() && !(Number(l.liquidation_gbp) >= 0)) return { error: `Product ${i + 1}: enter the liquidation £ as a number.` };
  }
  const supabase = await createClient();
  const head = { company_code: input.company, removal_order_id: input.removal_order_id.trim(), order_type: input.order_type, requested_on: input.requested_on || null, notes: input.notes.trim() || null };
  const { data: o, error } = input.id
    ? await supabase.from('removal_orders').update(head).eq('id', input.id).select('id').single()
    : await supabase.from('removal_orders').insert(head).select('id').single();
  if (error) return { error: /duplicate/i.test(error.message) ? 'That removal order ID is already entered for this company: open it instead.' : say(error) };
  for (const l of input.lines) {
    const n = (s: string) => (s.trim() === '' ? 0 : Number(s));
    const disposed = input.order_type === 'return' ? n(l.disposed) : Number(l.requested) - n(l.cancelled);   // disposal/liquidation: everything not cancelled
    const row = { order_id: o.id, product_id: l.product_id, fnsku: l.fnsku.trim() || null, asin: l.asin.trim() || null, requested_qty: Number(l.requested),
      cancelled_qty: n(l.cancelled), disposed_qty: disposed, disposition: l.disposition || null, loss_reason: l.loss_reason || null,
      liquidation_gbp: l.liquidation_gbp.trim() ? Number(l.liquidation_gbp) : null };
    const { error: e } = l.id ? await supabase.from('removal_lines').update(row).eq('id', l.id) : await supabase.from('removal_lines').insert(row);
    if (e) return { error: say(e) };
  }
  done(o.id);
  if (!input.id) redirect(`/returns/removals/${o.id}`);
  return { ok: true, status: 'Saved.' };
}

/** RET-06 AC1: a parcel of a removal order: tracking, carrier, ship date and how many of each product are in it. */
export async function addShipment(_: unknown, f: FormData): Promise<Result> {
  const order = Number(f.get('order'));
  const t = cleanTracking(String(f.get('tracking_no') ?? ''));
  if (!t.number) return { error: 'Enter the tracking number.' };
  const items: { line: number; qty: number }[] = [];
  for (const [k, v] of f.entries()) {
    const m = k.match(/^qty_(\d+)$/);
    if (m && String(v).trim() !== '') {
      const q = Number(v);
      if (!(Number.isInteger(q) && q >= 0)) return { error: 'Quantities are whole numbers, 0 or more.' };
      if (q > 0) items.push({ line: Number(m[1]), qty: q });
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('add_removal_shipment', { p_order: order, p_carrier: String(f.get('carrier') ?? '') || t.carrier, p_tracking: t.number,
    p_date: String(f.get('ship_date') ?? '') || null, p_items: items });
  if (error) return { error: say(error) };
  done(order);
  return { ok: true, status: 'Parcel added.' };
}
