'use server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { friendlyError, type Result } from '@/lib/data';
import { validateAction, validateAgendaItem } from '@/lib/agenda';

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

// ---------------------------------------------------------------- AGD-05..AGD-08: notes and action items

/** AGD-05 AC1: save a meeting's notes (anyone signed in; who saved them last and when is kept). */
export async function saveNotes(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { error } = await supabase.from('meeting_notes').upsert({ meeting_id: Number(f.get('meeting_id')), notes: String(f.get('notes') ?? '') }, { onConflict: 'meeting_id' });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Notes saved.' };
}

/** AGD-06 AC1: an action agreed at the meeting: what, who, and (optional) by when. */
export async function addAction(_: unknown, f: FormData): Promise<Result> {
  const v = { action: text(f, 'action'), owner: text(f, 'owner_id'), due: text(f, 'due_on') };
  const err = validateAction(v, '');
  if (err) return { error: err };
  const supabase = await createClient();
  const { error } = await supabase.from('meeting_actions').insert({ meeting_id: Number(f.get('meeting_id')), action: v.action, owner_id: v.owner, due_on: v.due || null });
  if (error) return { error: friendlyError(error) };
  done();
  return { ok: true, status: 'Action added.' };
}

/** AGD-06 AC2: mark an action done, or open it again (its owner, whoever added it, or an admin). */
export async function setActionDone(_: unknown, f: FormData): Promise<Result> {
  const done = f.get('done') === '1';
  const supabase = await createClient();
  const { data, error } = await supabase.from('meeting_actions').update({ done_at: done ? new Date().toISOString() : null }).eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only the person it is for, whoever added it, or an admin can change it.' };
  revalidatePath('/agenda');
  return { ok: true, status: done ? 'Done.' : 'Opened again.' };
}

/** AGD-06 AC2: remove an action (whoever added it, or an admin). */
export async function removeAction(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('meeting_actions').delete().eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: 'Only whoever added it, or an admin, can remove it.' };
  done();
  return { ok: true, status: 'Removed.' };
}

/** AGD-08 AC1: an admin records a meeting already held, to keep its notes and actions. */
export async function recordMeeting(_: unknown, f: FormData): Promise<Result> {
  const meets_on = text(f, 'meets_on');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meets_on)) return { error: 'Choose the date it was held.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('meetings').insert({ meets_on }).select('id');
  if (error) {
    if (/meetings_meets_on_key|duplicate/i.test(error.message)) return { error: 'There is already a meeting on that date.' };
    if (/row-level security|in the past/i.test(error.message)) return { error: 'Only an admin can record a meeting.' };
    return { error: friendlyError(error) };
  }
  if (!data?.length) return { error: 'Only an admin can record a meeting.' };
  done();
  return { ok: true, status: 'Meeting recorded: add its notes and actions below.' };
}

// ---------------------------------------------------------------- AGD-09: "I can't make it"

/** AGD-09 AC1/AC4: mark yourself (admins: anyone) unavailable for a meeting. The database records when. */
export async function markUnavailable(_: unknown, f: FormData): Promise<Result> {
  const row: Record<string, unknown> = { meeting_id: Number(f.get('meeting_id')), reason: text(f, 'reason') || null };
  const person = text(f, 'person_id');
  if (person) row.person_id = person;
  const supabase = await createClient();
  const { error } = await supabase.from('meeting_apologies').insert(row);
  if (error) {
    if (/duplicate|meeting_apologies_meeting_id_person_id_key/i.test(error.message)) return { error: 'Already marked as not able to make it.' };
    if (/row-level security/i.test(error.message)) return { error: 'You can only mark yourself.' };
    return { error: friendlyError(error) };
  }
  done();
  return { ok: true, status: 'Marked: you can\'t make it.' };
}

/** AGD-09 AC3: I can make it after all (your own; admins anyone's), until the meeting day. */
export async function markAvailable(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('meeting_apologies').delete().eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: /has taken place/i.test(error.message) ? 'This meeting has taken place.' : friendlyError(error) };
  if (!data?.length) return { error: 'You can only change your own.' };
  done();
  return { ok: true, status: 'Taken back: you can make it.' };
}

// ---------------------------------------------------------------- AGD-11: "I'll attend"

/** AGD-11 AC3: confirm you'll attend (admins can confirm someone); the time is the database's. It takes back "I can't make it". */
export async function confirmAttendance(_: unknown, f: FormData): Promise<Result> {
  const row: Record<string, unknown> = { meeting_id: Number(f.get('meeting_id')) };
  const person = text(f, 'person_id');
  if (person) row.person_id = person;
  const supabase = await createClient();
  const { error } = await supabase.from('meeting_confirmations').insert(row);
  if (error) {
    if (/duplicate|meeting_confirmations_meeting_id_person_id_key/i.test(error.message)) return { error: 'Already confirmed.' };
    if (/row-level security/i.test(error.message)) return { error: 'You can only confirm for yourself.' };
    if (/has taken place/i.test(error.message)) return { error: 'This meeting has taken place.' };
    return { error: friendlyError(error) };
  }
  done();
  return { ok: true, status: 'Confirmed: you\'ll attend.' };
}

/** AGD-11 AC3: take a confirmation back (your own; admins anyone's), until the meeting day. */
export async function withdrawAttendance(_: unknown, f: FormData): Promise<Result> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('meeting_confirmations').delete().eq('id', Number(f.get('id'))).select('id');
  if (error) return { error: /has taken place/i.test(error.message) ? 'This meeting has taken place.' : friendlyError(error) };
  if (!data?.length) return { error: 'You can only change your own.' };
  done();
  return { ok: true, status: 'Taken back.' };
}
