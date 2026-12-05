'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { PRICE_CHANGE_WAITING } from '@/lib/payments';

export async function updateUser(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('profiles').update({
    full_name: String(f.get('full_name') ?? '').trim(), role: String(f.get('role')), active: f.get('active') === 'on',
  }).eq('id', String(f.get('id'))).select('id');
  revalidatePath('/admin');
  if (error) return { error: /super admin/.test(error.message) ? error.message : friendlyError(error) };
  // ROLE-01 AC2: the database refuses anyone else without an error, so say so rather than look saved
  if (!data?.length) return { error: 'Only the super admin can change logins.' };
  return { ok: true };
}

export async function saveSettings(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  for (const [key, value] of f.entries()) {
    if (!key.startsWith('s:')) continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return { error: `${key.slice(2)} must be a number.` };
    const { error } = await supabase.from('settings').update({ value: n }).eq('key', key.slice(2));
    if (error) return { error: friendlyError(error) };
  }
  await supabase.rpc('refresh_all_flags');
  revalidatePath('/admin');
  return { ok: true };
}

export async function setFxRate(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const month = String(f.get('month'));
  const raw = String(f.get('rate') ?? '').trim();
  if (raw === '') {
    // back to the rate worked out from that month's payments
    const { data } = await supabase.from('fx_rates').delete().eq('month', month).eq('source', 'manual').select('month');
    if (!data?.length) {
      const { data: row } = await supabase.from('fx_rates').select('source').eq('month', month).maybeSingle();
      if (row?.source === 'manual') return { error: 'Only the super admin can override the monthly rate.' };
    }
    await supabase.rpc('recompute_fx_from_payments');
  } else {
    const rate = Number(raw);
    if (!(rate > 0)) return { error: 'Enter a rate such as 124.5' };
    const { error } = await supabase.from('fx_rates').upsert({ month, inr_per_gbp: rate, source: 'manual', updated_at: new Date().toISOString() });
    if (error) return { error: /row-level security/i.test(error.message) ? 'Only the super admin can override the monthly rate.' : friendlyError(error) };
  }
  revalidatePath('/admin');
  return { ok: true };
}

export async function acknowledgeBefore(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('acknowledge_flags_before', { p_month: String(f.get('month')), p_rule: String(f.get('rule') ?? '') || null });
  revalidatePath('/issues');
  revalidatePath('/');
  return error ? { error: friendlyError(error) } : { ok: true, status: `${data} flags marked as seen` };
}

export async function updateRateCard(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const raw = String(f.get('rate') ?? '').trim();
  const { error } = await supabase.from('products').update({
    agreed_courier_per_unit: raw === '' ? null : Number(raw),
    agreed_courier_currency: String(f.get('currency') ?? 'INR'),
    agreed_courier_from: String(f.get('from') ?? '') ? `${f.get('from')}-01` : null,  // <input type=month> gives YYYY-MM
  }).eq('id', Number(f.get('id')));
  if (error) return { error: friendlyError(error) };
  // PRD-12 AC1: a change to an existing rate is held for the super admin (the database keeps the old rate meanwhile)
  const { data: held } = await supabase.from('price_change_requests').select('id').eq('kind', 'rate_card').eq('entity_id', Number(f.get('id')))
    .eq('status', 'pending').gte('requested_at', new Date(Date.now() - 60_000).toISOString()).limit(1);
  revalidatePath('/products');
  if (held?.length) return { ok: true, status: PRICE_CHANGE_WAITING };
  await supabase.rpc('refresh_all_flags');
  return { ok: true };
}

/** Default VAT per company (admin only; every change is kept in the change history). */
export async function updateVat(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const vat = Number(String(f.get('vat') ?? '').replace('%', '').trim());
  if (!Number.isFinite(vat)) return { error: 'Enter the VAT as a number, e.g. 7.5' };
  const { error } = await supabase.rpc('set_vat', { p_code: String(f.get('code')), p_vat: vat, p_scheme: String(f.get('scheme') ?? '') });
  revalidatePath('/admin');
  return error ? { error: friendlyError(error) } : { ok: true };
}
