'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { parsePaymentChange, type PaymentChangeInput } from '@/lib/paymentChange';

const done = (): Result => { revalidatePath('/reconciliation'); revalidatePath('/'); return { ok: true }; };
const str = (f: FormData, k: string) => { const v = String(f.get(k) ?? '').trim(); return v === '' ? null : v; };

export async function addCreditNote(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const amount = Number(str(f, 'amount'));
  if (!(amount > 0)) return { error: 'Enter the credit amount.' };
  if (!str(f, 'reason')) return { error: 'Enter a reason.' };
  const { error } = await supabase.from('credit_notes').insert({
    period_month: str(f, 'period_month'), relates_to_month: str(f, 'relates_to_month'), company_code: str(f, 'company_code'),
    vendor_id: Number(str(f, 'vendor_id')), amount, currency: str(f, 'currency') ?? 'INR', reason: str(f, 'reason'),
  });
  return error ? { error: friendlyError(error) } : done();
}

export async function confirmPayment(f: FormData) {
  const supabase = await createClient();
  await supabase.rpc('edit_with_reason', { p_table: 'payments', p_id: Number(f.get('id')), p_patch: { confirmed: true }, p_reason: 'Confirmed as paid' });
  done();
}

export async function settleMonth(f: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('settle_month', { p_month: String(f.get('month')) });
  if (error) throw new Error(friendlyError(error) ?? 'Could not settle');
  done();
}

export async function reopenMonth(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('reopen_month', { p_month: String(f.get('month')), p_reason: String(f.get('reason') ?? '') });
  return error ? { error: friendlyError(error) } : done();
}

/** REC-11 AC3: match a payment that is (partly) not matched to any box to the month's boxes still to pay, oldest first. */
export async function matchPayment(f: FormData) {
  const supabase = await createClient();
  await supabase.rpc('link_payment', { p_payment_id: Number(f.get('id')) });
  done();
}

/** PAY-10: change a payment (amount, £, date, method, reference, notes) and the boxes it pays; its links are made again over
 *  the ticked boxes, oldest first. A payment in a settled month needs a reason. */
export async function updatePayment(id: number, input: PaymentChangeInput, settled: boolean): Promise<Result> {
  const parsed = parsePaymentChange(input, settled);
  if ('error' in parsed) return { error: parsed.error };
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_payment', { p_id: id, p: parsed.row });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/reconciliation'); revalidatePath('/reconciliation/pay'); revalidatePath('/purchases'); revalidatePath('/shipments', 'layout');
  return { ok: true, status: 'Payment changed and matched to the ticked boxes.' };
}
