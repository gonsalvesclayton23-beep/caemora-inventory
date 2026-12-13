'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError } from '@/lib/data';
import { getProfile, isSuperAdmin } from '@/lib/auth';
import { validateCategoryLabel } from '@/lib/categories';

/** PRD-23 AC3: only the super admin adds, renames or switches off a category (the database refuses anyone else too). */
export type CategoryState = { ok?: string; error?: string } | null;

async function guard() {
  const me = await getProfile();
  return isSuperAdmin(me) ? null : { error: 'Only the super admin can change the categories.' };
}
const done = (ok: string): CategoryState => { revalidatePath('/products/categories'); revalidatePath('/products'); return { ok }; };

export async function addCategory(_: CategoryState, f: FormData): Promise<CategoryState> {
  const g = await guard(); if (g) return g;
  const supabase = await createClient();
  const { data: all } = await supabase.from('product_categories').select('id, label, sort_order');
  const v = validateCategoryLabel(String(f.get('label') ?? ''), all ?? []);
  if ('error' in v) return v;
  const last = Math.max(0, ...(all ?? []).filter((c: any) => c.sort_order < 100000).map((c: any) => c.sort_order));
  const { error } = await supabase.from('product_categories').insert({ label: v.label, sort_order: last + 10 });
  if (error) return { error: friendlyError(error) ?? 'Could not add the category.' };
  return done(`${v.label} added.`);
}

export async function renameCategory(_: CategoryState, f: FormData): Promise<CategoryState> {
  const g = await guard(); if (g) return g;
  const id = Number(f.get('id'));
  const supabase = await createClient();
  const { data: all } = await supabase.from('product_categories').select('id, label');
  const v = validateCategoryLabel(String(f.get('label') ?? ''), all ?? [], id);
  if ('error' in v) return v;
  const { data, error } = await supabase.from('product_categories').update({ label: v.label }).eq('id', id).select('id');
  if (error) return { error: friendlyError(error) ?? 'Could not rename the category.' };
  if (!data?.length) return { error: 'You do not have permission to do that.' };
  return done('Saved');
}

/** A category no longer used for new products is switched off (kept on the products that have it), never deleted. */
export async function setCategoryActive(_: CategoryState, f: FormData): Promise<CategoryState> {
  const g = await guard(); if (g) return g;
  const id = Number(f.get('id')), active = f.get('active') === 'true';
  const supabase = await createClient();
  const { data, error } = await supabase.from('product_categories').update({ active }).eq('id', id).select('id');
  if (error) return { error: friendlyError(error) ?? 'Could not save.' };
  if (!data?.length) return { error: 'You do not have permission to do that.' };
  return done(active ? 'Switched on' : 'Switched off');
}
