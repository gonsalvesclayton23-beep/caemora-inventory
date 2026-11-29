'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateCount } from '@/lib/inventory';

const done = () => { revalidatePath('/inventory', 'layout'); revalidatePath('/cases', 'layout'); revalidatePath('/', 'layout'); };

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
  const { error } = await supabase.rpc('save_stock_count', { p_date: date, p_lines: lines });
  if (error) return { error: friendlyError(error) };
  done();
  redirect(`/inventory?counted=${lines.length}`);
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
