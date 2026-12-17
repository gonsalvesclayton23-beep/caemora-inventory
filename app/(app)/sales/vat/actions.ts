'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/** SAL-05 AC2: an admin records a quarter's VAT as paid; the database keeps who and when. */
export async function recordVatPaid(_: unknown, f: FormData): Promise<Result> {
  const amount = Number(text(f, 'amount'));
  const paidOn = text(f, 'paid_on');
  if (!(amount > 0)) return { error: 'Enter the amount paid.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return { error: 'Enter the date paid.' };
  const supabase = await createClient();
  const { error } = await supabase.from('vat_payments').insert({
    company_code: text(f, 'company'), quarter_end: text(f, 'quarter_end'), amount_gbp: amount, paid_on: paidOn, reference: text(f, 'reference') || null,
  });
  if (error) {
    if (/duplicate/i.test(error.message)) return { error: 'This quarter is already recorded as paid.' };
    if (/row-level security/i.test(error.message)) return { error: 'Only an admin can record VAT paid.' };
    return { error: /future|after the quarter/.test(error.message) ? error.message : friendlyError(error) };
  }
  revalidatePath('/sales/vat');
  return { ok: true, status: 'Recorded as paid.' };
}

/** SAL-05 AC2: undo a payment recorded by mistake. */
export async function undoVatPaid(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('vat_payments').delete().eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can undo it.' };
  revalidatePath('/sales/vat');
  return { ok: true, status: 'Undone.' };
}

/** SAL-06 AC1: which months a company's VAT quarters end in (admins). */
export async function setVatQuarters(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_vat_quarters', { p_code: text(f, 'company'), p_end: Number(f.get('end')) });
  if (error) return { error: /admin|three sets/.test(error.message) ? error.message : friendlyError(error) };
  revalidatePath('/sales/vat');
  return { ok: true, status: 'Quarters saved.' };
}
