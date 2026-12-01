'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';

export async function setFlagStatus(form: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const status = String(form.get('status'));
  if (!['acknowledged', 'resolved'].includes(status)) return;
  await supabase.from('flags').update({
    status,
    resolved_by: status === 'resolved' ? user?.id : null,
    resolved_at: status === 'resolved' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq('id', Number(form.get('id')));
  revalidatePath('/issues');
  revalidatePath('/', 'layout');
}

/** FLG-05 AC4: an admin turns a warning into a to-do for someone (a case with a due date). */
export async function assignWarning(_: unknown, f: FormData): Promise<Result> {
  const to = String(f.get('to') ?? '');
  if (!to) return { error: 'Choose who.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('assign_flag', { p_flag: Number(f.get('flag')), p_to: to, p_note: String(f.get('note') ?? '').trim() || null });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/issues');
  revalidatePath('/', 'layout');
  return { ok: true, status: 'Now a to-do.' };
}
