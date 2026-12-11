'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { DISPATCH_COMPANIES, parseCompanyDispatch } from '@/lib/dispatch';

/** DSP-06 (was DSP-01/DSP-04 as one total): the day's merchant fulfilled orders and units for each company, entered once the labels
 *  are taken; the day's total is their sum (worked out in the database). A company left blank is not entered (or is cleared);
 *  saving a day again corrects it. */
export async function saveDispatch(_: unknown, f: FormData): Promise<Result> {
  const day = String(f.get('day') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: 'Choose the day.' };
  const parsed = parseCompanyDispatch(DISPATCH_COMPANIES.map((c) => ({ company_code: c, orders: String(f.get(`orders_${c}`) ?? ''), units: String(f.get(`units_${c}`) ?? '') })));
  if (parsed.error) return { error: parsed.error };
  const note = String(f.get('note') ?? '').trim() || null;
  const supabase = await createClient();
  const { data: existing } = await supabase.from('daily_dispatch').select('id').eq('day', day).maybeSingle();
  const { error } = await supabase.rpc('save_dispatch_day', { p_day: day, p_rows: parsed.rows, p_note: note });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/dispatch');
  revalidatePath('/');
  return { ok: true, status: `${existing ? 'Corrected' : 'Saved'} ${day}: ${parsed.total.orders} orders, ${parsed.total.units} units in total.` };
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
