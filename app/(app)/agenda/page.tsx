import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { MEETING_NAME, actionStatus, attendees, fmtMinutes, markedAt, meetingDate, meetingTimes, minutesByPerson, noticeBy, sortOpenActions } from '@/lib/agenda';
import { ActionButtons, AddActionForm, AddTopicForm, AvailableAgain, MeetingForm, NotesForm, RecordMeetingForm, TopicActions, UnavailableForm } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agenda' };

type Item = { id: number; meeting_id: number; person_id: string; person_name: string | null; topic: string; minutes: number; notes: string | null };
type Meeting = { id: number; title: string; meets_on: string; starts_at: string | null };
type Note = { meeting_id: number; notes: string; updated_by_name: string | null; updated_at: string };
type Action = { id: number; meeting_id: number; meets_on: string; action: string; owner_id: string; owner_name: string | null; due_on: string | null;
  done_at: string | null; done_by_name: string | null; created_by: string | null; created_by_name: string | null };
type Apology = { id: number; meeting_id: number; person_id: string; person_name: string | null; reason: string | null; marked_at: string; marked_by: string | null; marked_by_name: string | null; late: boolean };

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
  const [{ data: rows }, { data: noteRows }, { data: actionRows }, { data: apologyRows }] = await Promise.all([
    supabase.from('v_agenda_items').select('id, meeting_id, person_id, person_name, topic, minutes, notes').in('meeting_id', ids).order('id'),
    supabase.from('v_meeting_notes').select('meeting_id, notes, updated_by_name, updated_at').in('meeting_id', ids),
    supabase.from('v_meeting_actions').select('*').in('meeting_id', ids).order('id'),
    supabase.from('v_meeting_apologies').select('id, meeting_id, person_id, person_name, reason, marked_at, marked_by, marked_by_name, late').in('meeting_id', ids).order('marked_at'),
  ]);
  const items = (rows ?? []) as Item[];
  const notes = new Map(((noteRows ?? []) as Note[]).map((n) => [n.meeting_id, n]));
  const actionsOf = (id: number) => ((actionRows ?? []) as Action[]).filter((a) => a.meeting_id === id);
  const open = sortOpenActions((openRows ?? []) as Action[]);
  const of = (id: number) => items.filter((i) => i.meeting_id === id);
  const apologiesOf = (id: number) => ((apologyRows ?? []) as Apology[]).filter((a) => a.meeting_id === id);
  const away = apologiesOf(m.id);
  const myApology = away.find((a) => a.person_id === me.id);
  const isAway = new Set(away.map((a) => a.person_id));
  const everyone = ((people ?? []) as { id: string; name: string }[]);
  const choices = admin ? everyone : null;
  const mine = of(m.id);
  const total = mine.reduce((t, i) => t + i.minutes, 0);
  // AGD-10: the agenda at a glance: when it starts and ends, who is coming, the running order and each person's minutes
  const times = meetingTimes(m.starts_at, mine.map((i) => i.minutes));
  const coming = attendees(everyone, away);
  const speakers = minutesByPerson(mine.filter((i) => !isAway.has(i.person_id)));
  const longest = Math.max(1, ...speakers.map((x) => x.minutes));
  const dayNo = new Date(`${m.meets_on}T00:00:00Z`).getUTCDate();
  const monShort = new Date(`${m.meets_on}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase();
  const weekday = new Date(`${m.meets_on}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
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
      {/* AGD-10 AC1: the next meeting in one card: date, start, end, length, and how far away */}
      <div className="card space-y-5">
        <div className="flex flex-wrap items-start gap-4">
          <div className="w-16 shrink-0 overflow-hidden rounded-lg border border-indigo-200 text-center dark:border-indigo-800" aria-hidden>
            <div className="bg-indigo-600 py-0.5 text-xs font-semibold tracking-wide text-white">{monShort}</div>
            <div className="py-1 text-2xl font-bold tabular-nums">{dayNo}</div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">Next meeting{daysTo === 0 ? ' · today' : daysTo === 1 ? ' · tomorrow' : ` · in ${daysTo} days`}</p>
            <h2 className="text-lg font-semibold">{m.title || MEETING_NAME}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{meetingDate(m.meets_on, null)}</p>
          </div>
          {admin && <MeetingForm id={m.id} meetsOn={m.meets_on} startsAt={m.starts_at} today={today} />}
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Fact label="Starts" value={times.start} note={times.assumed ? 'UK time · not set yet, 09:00 assumed' : 'UK time'} />
          <Fact label="Ends about" value={times.end} note={mine.length ? 'after the last topic' : 'no topics yet'} />
          <Fact label="Length" value={fmtMinutes(total)} note={`${mine.length} topic${mine.length === 1 ? '' : 's'}`} />
          <Fact label="Attending" value={`${coming.length} of ${everyone.length}`} note={away.length ? `${away.length} can't make it` : 'everyone so far'} />
        </dl>

        {/* AGD-10 AC2: what will be covered, in order, with its start time, who and how long */}
        <section>
          <h3 className="mb-2 font-medium">What will be covered</h3>
          {mine.length === 0
            ? <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">Nothing on the agenda yet. Add your topic below.</p>
            : (
              <ol className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                {mine.map((i, n) => (
                  <li key={i.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 border-b border-slate-200 px-3 py-2.5 last:border-b-0 dark:border-slate-800 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
                    <div className="tabular-nums">
                      <div className="font-semibold">{times.starts[n]}</div>
                      <div className="text-xs text-slate-500">{n + 1} of {mine.length}</div>
                      <div className="mt-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 sm:hidden">{fmtMinutes(i.minutes)}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium">{i.topic}</div>
                      <div className="text-sm text-slate-600 dark:text-slate-300">
                        {i.person_name ?? 'Someone'}{i.person_id === me.id ? ' (you)' : ''}
                        {isAway.has(i.person_id) && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">can&apos;t make it</span>}
                      </div>
                      {i.notes && <p className="text-sm text-slate-500">{i.notes}</p>}
                      {(admin || i.person_id === me.id) && <div className="mt-1"><TopicActions item={i} people={choices} /></div>}
                    </div>
                    <div className="hidden text-right sm:block">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-sm font-medium tabular-nums text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{fmtMinutes(i.minutes)}</span>
                    </div>
                  </li>
                ))}
                <li className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] gap-3 bg-slate-50 px-3 py-2 text-sm dark:bg-slate-900">
                  <span className="font-semibold tabular-nums">{times.end}</span><span className="text-slate-600 dark:text-slate-300">End</span>
                  <span className="text-right font-medium tabular-nums">{fmtMinutes(total)} in all</span>
                </li>
              </ol>
            )}
        </section>

        <div className="grid gap-5 md:grid-cols-2">
          {/* AGD-10 AC3: how many minutes each person has */}
          <section>
            <h3 className="mb-2 font-medium">Minutes per person</h3>
            {speakers.length === 0 ? <p className="text-sm text-slate-500">No one has a topic yet.</p> : (
              <ul className="space-y-1.5">
                {speakers.map((p) => (
                  <li key={p.id} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_4.5rem] items-center gap-2 text-sm">
                    <span className="truncate">{p.name}{p.id === me.id ? ' (you)' : ''}</span>
                    <span className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800"><span className="block h-2.5 rounded-full bg-indigo-500" style={{ width: `${Math.round(p.minutes / longest * 100)}%` }} /></span>
                    <span className="text-right tabular-nums">{fmtMinutes(p.minutes)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {/* AGD-10 AC2 / AGD-09: who is attending, and who can't make it (with when they said so) */}
          <section>
            <h3 className="mb-2 font-medium">Who&apos;s attending</h3>
            <ul className="flex flex-wrap gap-1.5">
              {coming.map((p) => <li key={p.id} className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">✓ {p.name}{p.id === me.id ? ' (you)' : ''}</li>)}
            </ul>
            <h4 className="mb-1 mt-3 text-sm font-medium">Can&apos;t make it{away.length ? ` (${away.length})` : ''}</h4>
            {away.length > 0 && (
              <ul className="space-y-1 text-sm">
                {away.map((a) => <li key={a.id}><Away a={a} />{(admin || a.person_id === me.id) && <> · <AvailableAgain id={a.id} self={a.person_id === me.id} /></>}</li>)}
              </ul>
            )}
            {myApology
              ? <p className="text-sm text-slate-500">You marked that you can&apos;t make it on {markedAt(myApology.marked_at)}.</p>
              : <p className="text-sm text-slate-500">Can&apos;t come? Say so by <span className="font-medium text-slate-700 dark:text-slate-200">{noticeBy(m.meets_on, m.starts_at)}</span> (24 hours before). When you mark it is recorded.</p>}
            {(!myApology || admin) && <div className="mt-2"><UnavailableForm meetingId={m.id} me={me.id} people={admin ? everyone : null} /></div>}
          </section>
        </div>

        {/* AGD-10 AC4: adding a topic is one short form under the agenda */}
        <details className="rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2 dark:border-indigo-900 dark:bg-indigo-950/30" open={mine.length === 0}>
          <summary className="cursor-pointer font-medium text-indigo-700 dark:text-indigo-300">+ Add a topic</summary>
          <p className="mb-2 mt-1 text-sm text-slate-500">What you want to talk about and how long you need. You can change or remove your own topics until the meeting.</p>
          <AddTopicForm meetingId={m.id} me={{ id: me.id, name: me.full_name }} people={choices} />
        </details>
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
          const missed = apologiesOf(p.id);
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
                {missed.length > 0 && (
                  <section>
                    <h3 className="text-sm font-medium text-slate-600 dark:text-slate-300">Couldn&apos;t make it</h3>
                    <ul className="mt-1 space-y-1 text-sm">{missed.map((a) => <li key={a.id}><Away a={a} /></li>)}</ul>
                  </section>
                )}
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

/** AGD-10 AC1: one fact about the meeting, large. */
function Fact({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900">
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-slate-500">{note}</dd>
    </div>
  );
}

/** AGD-09 AC2: name, reason, when marked, and late notice (less than 24 hours before the start). */
function Away({ a }: { a: Apology }) {
  return (
    <span>
      <span className="font-medium">{a.person_name ?? 'Someone'}</span>
      {a.reason && <span className="text-slate-600 dark:text-slate-300"> · {a.reason}</span>}
      <span className="text-slate-500"> · marked {markedAt(a.marked_at)}{a.marked_by && a.marked_by !== a.person_id && a.marked_by_name ? ` by ${a.marked_by_name}` : ''}</span>
      {' '}{a.late
        ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300">Late notice: less than 24 hours before</span>
        : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">In good time</span>}
    </span>
  );
}
