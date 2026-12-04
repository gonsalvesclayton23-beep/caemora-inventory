'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';

const done = (id: number): Result => { revalidatePath('/issues'); revalidatePath(`/cases/${id}`); revalidatePath('/', 'layout'); return { ok: true }; };
const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export async function reassignCase(_: unknown, f: FormData): Promise<Result> {
  const id = Number(f.get('id'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('reassign_case', { p_case: id, p_to: text(f, 'to'), p_note: text(f, 'note') || null });
  return error ? { error: friendlyError(error) } : { ...done(id), status: 'Reassigned.' };
}

/** FLG-04 AC5: there are no status buttons any more; a resolved case can be reopened. */
export async function reopenCase(_: unknown, f: FormData): Promise<Result> {
  const id = Number(f.get('id'));
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_case_status', { p_case: id, p_status: 'open' });
  return error ? { error: friendlyError(error) } : { ...done(id), status: 'Reopened.' };
}

const ticked = (f: FormData) => f.getAll('case').map(Number).filter((n) => Number.isInteger(n) && n > 0);

/** FLG-04 AC2: one reference (e.g. one Amazon case ID) on every ticked case of the shipment. */
export async function saveGroupReference(_: unknown, f: FormData): Promise<Result> {
  const ids = ticked(f);
  if (!ids.length) return { error: 'Tick at least one case.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_case_reference_many', { p_cases: ids, p_ref: text(f, 'ref') });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/shipments', 'layout');
  ids.forEach((id) => done(id));
  return { ok: true, status: `Reference saved on ${ids.length} case${ids.length === 1 ? '' : 's'}.` };
}

/** FLG-04 AC3: resolve every ticked case at once, each with its own outcome (shortages) and the shared note. All or nothing. */
export async function resolveGroup(_: unknown, f: FormData): Promise<Result> {
  const ids = ticked(f);
  if (!ids.length) return { error: 'Tick at least one case.' };
  const note = text(f, 'note');
  const items = [];
  for (const id of ids) {
    const outcome = text(f, `outcome_${id}`);
    const raw = text(f, `gbp_${id}`).replace(/[£,\s]/g, '');
    const gbp = raw === '' ? null : Number(raw);
    if (gbp != null && !(gbp >= 0)) return { error: 'Enter £ amounts as numbers, e.g. 38.22' };
    items.push({ case: id, outcome: outcome || null, gbp, note: note || null, ref: text(f, 'ref') || null });   // ref: returns cases keep it on the reimbursement
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc('resolve_cases', { p_items: items });
  if (error) return { error: friendlyError(error) };
  revalidatePath('/shipments', 'layout');
  revalidatePath('/returns', 'layout');
  revalidatePath('/losses', 'layout');
  ids.forEach((id) => done(id));
  return { ok: true, status: `Resolved ${ids.length} case${ids.length === 1 ? '' : 's'}.` };
}

/** Admin: which flag types create cases, who gets them, and the due time. */
export async function saveCaseRules(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const rules = f.getAll('rule').map(String);
  for (const rule of rules) {
    const assignTo = text(f, `assign_${rule}`);
    const patch = {
      creates_case: f.get(`on_${rule}`) === 'on',
      assign_to: assignTo === 'entered_by' ? 'entered_by' : assignTo === 'everyone' ? 'everyone' : 'person',
      assignee: assignTo === 'entered_by' || assignTo === 'admin' || assignTo === 'everyone' ? null : assignTo || null,
    };
    const { error } = await supabase.from('case_rules').update(patch).eq('rule', rule);
    if (error) return { error: friendlyError(error) };
  }
  const days = Number(text(f, 'due_days'));
  if (!Number.isInteger(days) || days < 1 || days > 60) return { error: 'Due time must be a whole number of working days, 1 to 60.' };
  const { error } = await supabase.from('settings').update({ value: days }).eq('key', 'case_due_working_days');
  if (error) return { error: friendlyError(error) };
  revalidatePath('/admin');
  return { ok: true };
}
