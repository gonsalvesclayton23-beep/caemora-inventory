'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateOrders, validateUnits } from '@/lib/dispatch';

/** DSP-01/DSP-04: the day's merchant fulfilled orders and units (all accounts and platforms), entered once the labels are taken;
 *  saving a day again corrects it. */
export async function saveDispatch(_: unknown, f: FormData): Promise<Result> {
  const day = String(f.get('day') ?? '');
  const raw = String(f.get('orders') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'Choose the day.' };
  const err = validateOrders(raw);
  if (err) return { error: err };
  const rawUnits = String(f.get('units') ?? '');
  const uErr = validateUnits(rawUnits, raw);
  if (uErr) return { error: uErr };
  const note = String(f.get('note') ?? '').trim() || null;
  const supabase = await createClient();
  const { data: existing } = await supabase.from('daily_dispatch').select('id').eq('day', day).maybeSingle();
  const { error } = existing
    ? await supabase.from('daily_dispatch').update({ orders: Number(raw), units: Number(rawUnits), note }).eq('id', existing.id)
    : await supabase.from('daily_dispatch').insert({ day, orders: Number(raw), units: Number(rawUnits), note });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/dispatch');
  revalidatePath('/');
  return { ok: true, status: existing ? `Corrected ${day}.` : `Saved ${day}.` };
}

/** DSP-03: the days dispatch runs; a missed one is flagged the next morning. Admin only (settings RLS). */
export async function saveDispatchDays(_: unknown, f: FormData): Promise<Result> {
  const days = f.getAll('days').map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (!days.length) return { error: 'Tick at least one day.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('settings').update({ value: days.join(',') }).eq('key', 'dispatch_days').select('key');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can change the dispatch days.' };
  await supabase.rpc('refresh_daily_checks', {});
  revalidatePath('/admin');
  return { ok: true, status: 'Saved.' };
}
