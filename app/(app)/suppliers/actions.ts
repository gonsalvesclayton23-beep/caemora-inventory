'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateSupplier, type SupplierInput } from '@/lib/suppliers';

export type NewSupplier = { id: number; name: string; default_currency: 'INR' | 'GBP'; kind: string };

/** SUP-12 AC1: add a supplier (admins and the India team); a near-duplicate name is refused by the database. */
export async function createSupplier(input: SupplierInput): Promise<Result & { supplier?: NewSupplier }> {
  const v = validateSupplier(input);
  if ('error' in v) return { error: v.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from('vendors').insert(v.row).select('id, name, default_currency, kind').single();
  if (error) return { error: friendlyError(error) };
  revalidatePath('/suppliers');
  revalidatePath('/purchases/new');
  return { ok: true, status: `${data.name} added.`, supplier: data as NewSupplier };
}

/** SUP-12 AC3: edit a supplier or switch it off/on (admins only; the database refuses anyone else). */
export async function updateSupplier(id: number, input: SupplierInput & { active: boolean }): Promise<Result> {
  const v = validateSupplier(input);
  if ('error' in v) return { error: v.error };
  const supabase = await createClient();
  const { data, error } = await supabase.from('vendors').update({ ...v.row, active: input.active }).eq('id', id).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only an admin can change a supplier.' };
  revalidatePath('/suppliers');
  revalidatePath(`/suppliers/${id}`);
  return { ok: true, status: 'Saved.' };
}
