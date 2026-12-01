'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateCount } from '@/lib/inventory';

const done = () => { revalidatePath('/inventory', 'layout'); revalidatePath('/issues'); revalidatePath('/cases', 'layout'); revalidatePath('/', 'layout'); };

/** INV-02: save a count; only products with a figure are in it. */
export async function saveCount(_: unknown, f: FormData): Promise<Result> {
  const date = String(f.get('counted_on') ?? '');
  const lines: { product_id: number; qty: string }[] = [];
  for (const [k, v] of f.entries()) {
    const m = k.match(/^q:(\d+)$/);
    if (!m) continue;
    const err = validateCount(String(v));
    if (err) return { error: err };
    if (String(v).trim() !== '') lines.push({ product_id: Number(m[1]), qty: String(v).trim() });
  }
  if (!lines.length) return { error: 'Enter at least one count.' };
  const supabase = await createClient();
  const session = Number(f.get('session')) || null;   // INV-07: rows already saved from this sheet are part of the same count
  const { error } = await supabase.rpc('save_stock_count', { p_date: date, p_lines: lines, p_session: session });
  if (error) return { error: friendlyError(error) };
  done();
  redirect(`/inventory?counted=${lines.length}`);
}

/** INV-07: save one product's count from the count sheet. The first row saved starts the count; the sheet passes its
 *  number back with the next rows, so they all go into the same count. */
export async function saveOneCount(productId: number, date: string, qty: string, session: number | null): Promise<{ ok?: boolean; error?: string; session?: number }> {
  const err = validateCount(qty);
  if (err || qty.trim() === '') return { error: err ?? 'Enter a number of units, 0 or more' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Enter the date of the count.' };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('save_stock_count', { p_date: date, p_lines: [{ product_id: productId, qty: qty.trim() }], p_session: session });
  if (error) return { error: friendlyError(error) ?? 'Could not save.' };
  done();
  return { ok: true, session: Number(data) };
}

/** INV-08 AC1: an admin sets (or clears) who to contact to reorder this product. */
export async function setOwner(_: unknown, f: FormData): Promise<Result> {
  const raw = String(f.get('owner') ?? '');
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_product_owner', { p_product: Number(f.get('product')), p_colleague: raw ? Number(raw) : null });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Saved.' };
}

export async function correctCount(_: unknown, f: FormData): Promise<Result> {
  const err = validateCount(String(f.get('qty') ?? ''));
  if (err || String(f.get('qty') ?? '').trim() === '') return { error: err ?? 'Enter a number of units, 0 or more' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('correct_count', { p_event: Number(f.get('event')), p_qty: Number(f.get('qty')) });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Count corrected.' };
}

export async function setReorder(_: unknown, f: FormData): Promise<Result> {
  const num = (k: string) => { const s = String(f.get(k) ?? '').trim(); return s === '' ? null : Number(s); };
  const level = num('level'), qty = num('qty');
  if ((level != null && !(Number.isInteger(level) && level >= 0)) || (qty != null && !(Number.isInteger(qty) && qty > 0))) {
    return { error: 'Reorder level must be a whole number, 0 or more; reorder quantity more than 0.' };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_reorder', { p_product: Number(f.get('product')), p_level: level, p_qty: qty });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Saved.' };
}

export async function markOrdered(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('mark_ordered', { p_product: Number(f.get('product')), p_ref: String(f.get('ref') ?? ''), p_date: String(f.get('date') ?? '') || null });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Marked as ordered.' };
}

export async function saveCountDay(_: unknown, f: FormData): Promise<Result> {
  const d = Number(f.get('day'));
  if (!(Number.isInteger(d) && d >= 0 && d <= 6)) return { error: 'Choose a day.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('settings').update({ value: d }).eq('key', 'inventory_count_day').select('key');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can change the count day.' };
  await supabase.rpc('refresh_count_overdue', {});
  done();
  revalidatePath('/admin');
  return { ok: true };
}
