'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import type { Warning } from '@/lib/payments';

export interface PayInput {
  vendorId: number; company: string; currency: 'INR' | 'GBP'; month: string; kind: 'opening' | 'closing' | 'other';
  amount: string; amountGbp: string; paidOn: string; method: string; reference: string; paidFromCompany: string; notes: string;
  items: ({ shipment_id: number } | { line_id: number })[]; warnings: { invoice: string; items: Warning[] }[];
}

/** PAY-05: record a payment from the UK and link it to the ticked boxes (oldest first); PAY-03 AC3: keep what was shown. */
export async function recordPayment(p: PayInput): Promise<Result> {
  const amount = Number(p.amount);
  if (!(amount > 0)) return { error: 'Enter the amount paid.' };
  if (p.amountGbp && !(Number(p.amountGbp) > 0)) return { error: 'Enter the £ that left the account, or leave it blank.' };
  if (!p.paidOn) return { error: 'Enter the date paid.' };
  if (p.kind !== 'closing' && !p.items.length) return { error: 'Tick the boxes this payment is for.' };
  if (!p.method) return { error: 'Choose how it was paid.' };
  const other = p.paidFromCompany === '__other';
  const supabase = await createClient();
  const { error } = await supabase.rpc('record_payment', { p: {
    vendor_id: p.vendorId, company_code: p.company, currency: p.currency, period_month: p.month, kind: p.kind, amount,
    amount_gbp: p.amountGbp ? Number(p.amountGbp) : null, paid_on: p.paidOn, method: p.method.trim() || null, reference: p.reference.trim() || null,
    paid_from_company: other ? null : p.paidFromCompany || p.company, paid_from: other ? 'Personal / other' : p.paidFromCompany || p.company,
    notes: p.notes.trim() || null, items: p.items, warnings_seen: p.warnings.filter((w) => w.items.length),
  } });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/reconciliation'); revalidatePath('/reconciliation/pay'); revalidatePath('/purchases');
  return { ok: true, status: 'Payment recorded and linked to its boxes.' };
}

/** PAY-06 AC2: an admin adds a payment method (e.g. a new card). */
export async function addPaymentMethod(name: string): Promise<Result> {
  const n = name.trim().replace(/\s+/g, ' ');
  if (!n) return { error: 'Type the name of the method.' };
  const supabase = await createClient();
  const { error } = await supabase.from('payment_methods').insert({ name: n });
  if (error) return { error: error.code === '23505' ? 'That method is already on the list.' : friendlyError(error) };
  revalidatePath('/reconciliation'); revalidatePath('/reconciliation/pay');
  return { ok: true, status: `${n} added.` };
}
