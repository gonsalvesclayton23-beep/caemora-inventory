'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';

/** PRD-12 AC3: the super admin approves or rejects a held price change (the database refuses anyone else). */
export async function decidePriceChange(id: number, approve: boolean, note: string): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('decide_price_change', { p_request: id, p_approve: approve, p_note: note || null });
  if (error) return { error: friendlyError(error) };
  if (approve) await supabase.rpc('refresh_all_flags');   // a new agreed rate changes the "above rate card" warnings
  revalidatePath('/products'); revalidatePath('/margins'); revalidatePath('/issues');
  return { ok: true, status: approve ? 'Approved and applied.' : 'Rejected; nothing changed.' };
}

/** PRD-12 AC5: the person who asked, or an admin, withdraws it. */
export async function withdrawPriceChange(id: number): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.rpc('withdraw_price_change', { p_request: id });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/products'); revalidatePath('/margins'); revalidatePath('/issues');
  return { ok: true, status: 'Withdrawn.' };
}
