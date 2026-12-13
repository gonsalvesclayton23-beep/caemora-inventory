import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { MEETING_NAME, actionStatus, fmtMinutes, meetingDate, runningTimes, sortOpenActions } from '@/lib/agenda';
import { ActionButtons, AddActionForm, AddTopicForm, MeetingForm, NotesForm, RecordMeetingForm, TopicActions } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agenda' };

type Item = { id: number; meeting_id: number; person_id: string; person_name: string | null; topic: string; minutes: number; notes: string | null };
type Meeting = { id: number; title: string; meets_on: string; starts_at: string | null };
type Note = { meeting_id: number; notes: string; updated_by_name: string | null; updated_at: string };
type Action = { id: number; meeting_id: number; meets_on: string; action: string; owner_id: string; owner_name: string | null; due_on: string | null;
  done_at: string | null; done_by_name: string | null; created_by: string | null; created_by_name: string | null };

const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const savedAt = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: UK_TZ });

/** AGD-01..AGD-08: the Caemora Group core meeting (about once a month). Everyone puts their topics on the next meeting's
 *  agenda; each meeting held keeps its notes and the actions agreed, and open actions are followed up until done. */
export default async function AgendaPage() {
  const me = await getProfile();
  const admin = isAdmin(me);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const supabase = await createClient();
  // AGD-04 AC1: the next meeting (made one month after the last one if no date is set yet)
  const { data: nextId, error } = await supabase.rpc('next_meeting');
  if (error || nextId == null) return <p className="text-red-600">Could not open the agenda: {error?.message ?? 'no meeting'}</p>;
  const [{ data: meeting }, { data: past }, { data: people }, { data: openRows }] = await Promise.all([
    supabase.from('meetings').select('id, title, meets_on, starts_at').eq('id', nextId).single(),
    // AGD-05 AC2: the meetings held (today's too, so notes can be taken during it), most recent first
    supabase.from('meetings').select('id, title, meets_on, starts_at').lte('meets_on', today).order('meets_on', { ascending: false }).limit(12),
    supabase.rpc('meeting_people'),
    supabase.from('v_meeting_actions').select('*').is('done_at', null),
  ]);
  const m = meeting as Meeting;
  const held = (past ?? []) as Meeting[];
  const ids = [...new Set([m.id, ...held.map((p) => p.id)])];
  const [{ data: rows }, { data: noteRows }, { data: actionRows }] = await Promise.all([
    supabase.from('v_agenda_items').select('id, meeting_id, person_id, person_name, topic, minutes, notes').in('meeting_id', ids).order('id'),
    supabase.from('v_meeting_notes').select('meeting_id, notes, updated_by_name, updated_at').in('meeting_id', ids),
    supabase.from('v_meeting_actions').select('*').in('meeting_id', ids).order('id'),
  ]);
  const items = (rows ?? []) as Item[];
  const notes = new Map(((noteRows ?? []) as Note[]).map((n) => [n.meeting_id, n]));
  const actionsOf = (id: number) => ((actionRows ?? []) as Action[]).filter((a) => a.meeting_id === id);
  const open = sortOpenActions((openRows ?? []) as Action[]);
  const of = (id: number) => items.filter((i) => i.meeting_id === id);
  const everyone = ((people ?? []) as { id: string; name: string }[]);
  const choices = admin ? everyone : null;
  const mine = of(m.id);
  const total = mine.reduce((t, i) => t + i.minutes, 0);
  const starts = runningTimes(m.starts_at, mine.map((i) => i.minutes));
  const daysTo = Math.round((Date.parse(m.meets_on) - Date.parse(today)) / 86400000);
  const canChange = (a: Action) => admin || a.owner_id === me.id || a.created_by === me.id;
  const canRemove = (a: Action) => admin || a.created_by === me.id;
  const due = (a: Action) => {
    const st = actionStatus(a, today);
    if (!a.due_on) return null;
    return <span className={st === 'overdue' ? 'font-medium text-red-600' : st === 'due' ? 'font-medium text-amber-600' : 'text-slate-500'}>
      {st === 'overdue' ? 'Overdue · ' : st === 'due' ? 'Due today · ' : 'Due '}{shortDate(a.due_on)}</span>;
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Agenda</h1>
      <div className="card space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">Next meeting{daysTo === 0 ? ' · today' : daysTo === 1 ? ' · tomorrow' : ` · in ${daysTo} days`}</p>
            <h2 className="text-lg font-semibold">{m.title || MEETING_NAME}</h2>
            <p className="font-medium">{meetingDate(m.meets_on, m.starts_at)}</p>
          </div>
          {admin && <MeetingForm id={m.id} meetsOn={m.meets_on} startsAt={m.starts_at} today={today} />}
        </div>
        <p className="text-sm text-slate-500">
          {mine.length ? `${mine.length} topic${mine.length === 1 ? '' : 's'} · ${fmtMinutes(total)} in all` : 'Nothing on the agenda yet.'}
          {' '}Add what you want to talk about and how long you need. You can change or remove your own topics until the meeting.
        </p>
        {mine.length > 0 && (
          <ol className="divide-y divide-slate-200 dark:divide-slate-800">
            {mine.map((i, n) => (
              <li key={i.id} className="py-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="w-6 text-slate-400">{n + 1}.</span>
                  {starts[n] && <span className="tabular-nums text-sm text-slate-500">{starts[n]}</span>}
                  <span className="font-medium">{i.topic}</span>
                  <span className="text-sm text-slate-600 dark:text-slate-300">{i.person_name ?? 'Someone'}</span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{fmtMinutes(i.minutes)}</span>
                  {(admin || i.person_id === me.id) && <span className="ml-auto"><TopicActions item={i} people={choices} /></span>}
                </div>
                {i.notes && <p className="ml-9 text-sm text-slate-500">{i.notes}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="card space-y-2">
        <h2 className="font-medium">Add a topic</h2>
        <AddTopicForm meetingId={m.id} me={{ id: me.id, name: me.full_name }} people={choices} />
      </div>

      {/* AGD-07: every action not done yet, from every meeting */}
      <div className="card space-y-2">
        <h2 className="font-medium">Open actions <span className="text-sm font-normal text-slate-500">· {open.length ? `${open.length} not done yet` : 'none: everything agreed is done'}</span></h2>
        {open.length > 0 && (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {open.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span className="font-medium">{a.action}</span>
                <span className={`text-sm ${a.owner_id === me.id ? 'font-medium text-indigo-700 dark:text-indigo-300' : 'text-slate-600 dark:text-slate-300'}`}>{a.owner_name ?? 'Someone'}{a.owner_id === me.id ? ' (you)' : ''}</span>
                <span className="text-sm">{due(a)}</span>
                <span className="text-xs text-slate-500">from the meeting of {shortDate(a.meets_on)}</span>
                <span className="ml-auto"><ActionButtons id={a.id} done={false} canChange={canChange(a)} canRemove={false} label={a.action} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* AGD-05/AGD-06: each meeting held keeps its notes and actions; the most recent opens first */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Past meetings: notes and actions</h2>
          {admin && <RecordMeetingForm today={today} />}
        </div>
        {!held.length && <p className="text-sm text-slate-500">No meeting has been held yet. After the meeting, its notes and actions go here{admin ? '; to keep the notes of a meeting held before, use Record an earlier meeting' : ''}.</p>}
        {held.map((p, n) => {
          const its = of(p.id), note = notes.get(p.id), acts = actionsOf(p.id);
          const left = acts.filter((a) => !a.done_at).length;
          return (
            <details key={p.id} open={n === 0} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
              <summary className="cursor-pointer">
                <span className="font-medium">{meetingDate(p.meets_on, p.starts_at)}</span>
                <span className="text-sm text-slate-500"> · {its.length} topic{its.length === 1 ? '' : 's'} · {note?.notes.trim() ? 'notes' : 'no notes yet'} · {acts.length} action{acts.length === 1 ? '' : 's'}{left ? ` (${left} open)` : ''}</span>
              </summary>
              <div className="mt-3 space-y-4">
                <section>
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-300">Agenda</h3>
                  <ol className="mt-1 list-decimal space-y-1 pl-6 text-sm">
                    {its.map((i) => <li key={i.id}><span className="font-medium">{i.topic}</span> · {i.person_name ?? 'Someone'} · {fmtMinutes(i.minutes)}{i.notes ? <span className="text-slate-500"> · {i.notes}</span> : null}</li>)}
                    {!its.length && <li className="list-none text-slate-500">Nothing was on the agenda.</li>}
                  </ol>
                </section>
                <section className="space-y-1">
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-300">Meeting notes</h3>
                  <NotesForm meetingId={p.id} notes={note?.notes ?? ''} />
                  {note && <p className="text-xs text-slate-500">Last saved by {note.updated_by_name ?? 'someone'}, {savedAt(note.updated_at)}</p>}
                </section>
                <section className="space-y-2">
                  <h3 className="text-sm font-medium text-slate-600 dark:text-slate-300">Actions</h3>
                  {acts.length > 0 && (
                    <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
                      {acts.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5">
                          <span className={a.done_at ? 'text-slate-400 line-through' : 'font-medium'}>{a.action}</span>
                          <span className="text-slate-600 dark:text-slate-300">{a.owner_name ?? 'Someone'}</span>
                          {a.done_at ? <span className="text-emerald-600">Done {shortDate(a.done_at)}{a.done_by_name ? ` by ${a.done_by_name}` : ''}</span> : due(a)}
                          <span className="ml-auto"><ActionButtons id={a.id} done={!!a.done_at} canChange={canChange(a)} canRemove={canRemove(a)} label={a.action} /></span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <AddActionForm meetingId={p.id} people={everyone} me={me.id} />
                </section>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
