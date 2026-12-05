'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import type { Warning } from '@/lib/payments';

export interface PayInput {
  vendorId: number; company: string; currency: 'INR' | 'GBP'; month: string; kind: 'opening' | 'closing' | 'other';
  amount: string; amountGbp: string; paidOn: string; method: string; reference: string; paidFromCompany: string; notes: string;
  invoices: string[]; warnings: { invoice: string; items: Warning[] }[];
}

/** PAY-02: record a payment from the UK and link it to the ticked invoices (oldest first); PAY-03 AC3: keep what was shown. */
export async function recordPayment(p: PayInput): Promise<Result> {
  const amount = Number(p.amount);
  if (!(amount > 0)) return { error: 'Enter the amount paid.' };
  if (p.amountGbp && !(Number(p.amountGbp) > 0)) return { error: 'Enter the £ that left the account, or leave it blank.' };
  if (!p.paidOn) return { error: 'Enter the date paid.' };
  if (p.kind !== 'closing' && !p.invoices.length) return { error: 'Tick the invoices this payment is for.' };
  const other = p.paidFromCompany === '__other';
  const supabase = await createClient();
  const { error } = await supabase.rpc('record_payment', { p: {
    vendor_id: p.vendorId, company_code: p.company, currency: p.currency, period_month: p.month, kind: p.kind, amount,
    amount_gbp: p.amountGbp ? Number(p.amountGbp) : null, paid_on: p.paidOn, method: p.method.trim() || null, reference: p.reference.trim() || null,
    paid_from_company: other ? null : p.paidFromCompany || p.company, paid_from: other ? 'Personal / other' : p.paidFromCompany || p.company,
    notes: p.notes.trim() || null, invoices: p.invoices, warnings_seen: p.warnings.filter((w) => w.items.length),
  } });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/reconciliation'); revalidatePath('/reconciliation/pay'); revalidatePath('/purchases');
  return { ok: true, status: 'Payment recorded and linked to its invoices.' };
}
