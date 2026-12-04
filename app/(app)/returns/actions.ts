'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { cleanTracking, validateParts } from '@/lib/returns';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const num = (f: FormData, k: string) => { const s = text(f, k); return s === '' ? null : Number(s); };
const done = (id?: number) => { revalidatePath('/returns', 'layout'); if (id) revalidatePath(`/returns/${id}`); revalidatePath('/inventory', 'layout'); revalidatePath('/issues'); revalidatePath('/', 'layout'); };
const say = (e: { message?: string } | null) => (e?.message && !/row-level|permission/i.test(e.message) ? e.message : friendlyError(e) ?? 'Could not save.');

/** RET-01: add or correct a customer return or an Amazon removal. The product is matched in the database (FNSKU, ASIN, name). */
export async function saveReturn(_: unknown, f: FormData): Promise<Result> {
  const kind = text(f, 'kind') === 'removal' ? 'removal' : 'customer';
  const qty = num(f, 'qty');
  if (!text(f, 'company')) return { error: 'Choose the company.' };
  if (!(qty != null && Number.isInteger(qty) && qty > 0)) return { error: 'Enter the quantity, 1 or more.' };
  if (kind === 'customer' && !text(f, 'platform')) return { error: 'Choose the platform.' };
  if (kind === 'removal' && !text(f, 'removal_order_id')) return { error: 'Enter the removal order ID.' };
  // PRD-10: always a catalogue product (the database refuses anything else entered on screen)
  const productId = Number(f.get('product_id')) || null;
  if (!productId) return { error: 'Choose the product from the catalogue.' };
  const t = cleanTracking(text(f, 'tracking_no'));
  const dispatched = num(f, 'dispatched_qty');
  const refund = num(f, 'refund_gbp');
  if (refund != null && !(refund >= 0)) return { error: 'Enter the refund as £, e.g. 29.99' };
  const postage = num(f, 'return_postage_gbp');
  if (postage != null && !(postage >= 0)) return { error: 'Enter the return postage as £, e.g. 3.20' };
  const refundType = text(f, 'refund_type') || null;
  const row = {
    kind, company_code: text(f, 'company'), platform: kind === 'customer' ? text(f, 'platform') : null,
    product_id: productId, asin: text(f, 'asin') || null, fnsku: text(f, 'fnsku') || null, qty,
    dispatched_qty: kind === 'removal' ? dispatched : null, removal_order_id: kind === 'removal' ? text(f, 'removal_order_id') : null,
    removal_date: kind === 'removal' ? text(f, 'removal_date') || null : null, return_reason: text(f, 'return_reason') || null,
    buyer: text(f, 'buyer') || null, order_ref: text(f, 'order_ref') || null, carrier: text(f, 'carrier') || t.carrier,
    tracking_no: t.number || null, tracking_date: text(f, 'tracking_date') || null, refund_gbp: refund, notes: text(f, 'notes') || null,
    ...(kind === 'customer' ? { refund_type: refundType, refund_on: text(f, 'refund_on') || null, return_postage_gbp: postage } : {}),
  };
  const id = Number(f.get('id')) || null;
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from('returns').update(row).eq('id', id).select('id')
    : await supabase.from('returns').insert(row).select('id');
  if (error) return { error: say(error) };
  if (!data?.length) return { error: 'Only an admin or the India team can do this.' };
  done(data[0].id);
  if (!id) redirect(`/returns/${data[0].id}`);
  return { ok: true, status: 'Saved.' };
}

/** RET-02: received (date, quantity, split by condition); "received by" is the person signed in. Saving again corrects it. */
export async function receiveReturn(_: unknown, f: FormData): Promise<Result> {
  const id = Number(f.get('id'));
  const qty = num(f, 'received_qty');
  if (!(qty != null && Number.isInteger(qty) && qty >= 0)) return { error: 'Enter the quantity received, 0 or more.' };
  const parts: { condition: string; qty: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const c = text(f, `cond_${i}`), q = text(f, `qty_${i}`);
    if (!c && !q) continue;
    parts.push({ condition: c, qty: Number(q) });
  }
  if (qty > 0) { const err = validateParts(qty, parts); if (err) return { error: err }; }
  const supabase = await createClient();
  const { error } = await supabase.rpc('receive_return', { p_return: id, p_date: text(f, 'received_on'), p_qty: qty, p_parts: qty > 0 ? parts : [] });
  if (error) return { error: say(error) };
  done(id);
  return { ok: true, status: 'Received.' };
}

/** RET-03: the action for one part (back to inventory, refurbish, send to FBA, dispose …). */
export async function actionPart(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('action_return_part', {
    p_part: Number(f.get('part')), p_action: text(f, 'action'), p_date: text(f, 'action_on') || null,
    p_remark: text(f, 'remark') || null, p_loss_reason: text(f, 'loss_reason') || null,
  });
  if (error) return { error: say(error) };
  done(Number(f.get('return')));
  return { ok: true, status: 'Saved.' };
}

export async function markRefurbished(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_refurbished', { p_part: Number(f.get('part')), p_date: text(f, 'on') || null });
  if (error) return { error: say(error) };
  done(Number(f.get('return')));
  return { ok: true, status: 'Added to home stock.' };
}

export async function markSentFba(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_sent_fba', { p_part: Number(f.get('part')), p_ref: text(f, 'ref'), p_date: text(f, 'on') || null });
  if (error) return { error: say(error) };
  done(Number(f.get('return')));
  return { ok: true, status: 'Sent.' };
}

/** Settings (admin): add or rename an item in a list, switch it on or off. */
export async function saveListItem(_: unknown, f: FormData): Promise<Result> {
  const kind = text(f, 'kind'), label = text(f, 'label');
  if (!label) return { error: 'Enter the name.' };
  const code = text(f, 'code') || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const row: Record<string, unknown> = { kind, code, label, active: f.get('active') ? f.get('active') === 'on' : true };
  if (kind === 'action') row.effect = text(f, 'effect') || 'none';
  if (kind === 'carrier') row.track_url = text(f, 'track_url') || null;
  const supabase = await createClient();
  const { data, error } = await supabase.from('return_lists').upsert(row, { onConflict: 'kind,code' }).select('code');
  if (error) return { error: say(error) };
  if (!data?.length) return { error: 'Only an admin can change the lists.' };
  revalidatePath('/returns', 'layout');
  return { ok: true, status: 'Saved.' };
}

export async function saveReturnDays(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  for (const key of ['returns_chase_days', 'frequent_returns_count', 'frequent_returns_days', 'removal_in_process_days', 'amazon_claim_days']) {
    const v = Number(text(f, key));
    if (!(Number.isInteger(v) && v >= 1 && v <= 365)) return { error: 'Each number must be a whole number from 1 to 365.' };
    const { data, error } = await supabase.from('settings').update({ value: v }).eq('key', key).select('key');
    if (error) return { error: say(error) };
    if (!data?.length) return { error: 'Only an admin can change these.' };
  }
  await supabase.rpc('refresh_return_flags', { p_return: null, p_today: null });
  revalidatePath('/returns', 'layout');
  return { ok: true, status: 'Saved.' };
}
