'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateAgendaItem } from '@/lib/agenda';

const text = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const done = () => revalidatePath('/agenda');
// the database decides who may change what (AGD-02/AGD-03/AGD-04); these turn its refusals into plain English
const refused = (e: { message?: string } | null) =>
  e && /row-level security/i.test(e.message ?? '') ? 'You can only add or change your own topics.' : null;
const past = (e: { message?: string } | null) => (e && /has taken place/i.test(e.message ?? '') ? 'This meeting has taken place: its agenda can\'t be changed.' : null);

/** AGD-02 AC1/AC3, AGD-03 AC1: add a topic to a meeting, or correct one. Admins can choose whose topic it is. */
export async function saveAgendaItem(_: unknown, f: FormData): Promise<Result> {
  const v = { topic: text(f, 'topic'), minutes: text(f, 'minutes') };
  const err = validateAgendaItem(v);
  if (err) return { error: err };
  const id = Number(f.get('id')) || null;
  const row: Record<string, unknown> = { topic: v.topic, minutes: Number(v.minutes), notes: text(f, 'notes') || null };
  const person = text(f, 'person_id');
  if (person) row.person_id = person;
  const supabase = await createClient();
  const { data, error } = id
    ? await supabase.from('agenda_items').update(row).eq('id', id).select('id')
    : await supabase.from('agenda_items').insert({ ...row, meeting_id: Number(f.get('meeting_id')) }).select('id');
  if (error) return { error: past(error) ?? refused(error) ?? friendlyError(error) };
  if (!data?.length) return { error: 'You can only change your own topics.' };
  done();
  return { ok: true, status: id ? 'Saved.' : 'Added to the agenda.' };
}

/** AGD-03 AC1: take a topic off the agenda. */
export async function removeAgendaItem(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('agenda_items').delete().eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: past(error) ?? friendlyError(error) };
  if (!data?.length) return { error: 'You can only remove your own topics.' };
  done();
  return { ok: true, status: 'Removed.' };
}

/** AGD-04 AC2: an admin changes the meeting's date and (optional) start time. */
export async function changeMeeting(_: unknown, f: FormData): Promise<Result> {
  const meets_on = text(f, 'meets_on');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meets_on)) return { error: 'Choose the date.' };
  const t = text(f, 'starts_at');
  if (t && !/^\d{2}:\d{2}$/.test(t)) return { error: 'Enter the time as hh:mm.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('meetings').update({ meets_on, starts_at: t || null }).eq('id', Number(f.get('id'))).select('id');
  if (error) {
    if (/meetings_meets_on_key|duplicate/i.test(error.message)) return { error: 'There is already a meeting on that date.' };
    if (/in the past/i.test(error.message)) return { error: 'The meeting date can\'t be in the past.' };
    return { error: friendlyError(error) };
  }
  if (!data?.length) return { error: 'Only an admin can change the meeting date.' };
  done();
  return { ok: true, status: 'Meeting date saved.' };
}
