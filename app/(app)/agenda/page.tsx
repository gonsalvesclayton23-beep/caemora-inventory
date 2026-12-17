import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { MEETING_NAME, actionStatus, attendance, fmtMinutes, markedAt, meetingDate, meetingTimes, minutesByPerson, noticeBy, sortOpenActions } from '@/lib/agenda';
import { ActionButtons, AddActionForm, AddTopicForm, AttendForm, AvailableAgain, MeetingForm, NotesView, PrintButton, RecordMeetingForm, TopicActions, UnavailableForm, WithdrawAttendance } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agenda' };

type Item = { id: number; meeting_id: number; person_id: string; person_name: string | null; topic: string; minutes: number; notes: string | null };
type Meeting = { id: number; title: string; meets_on: string; starts_at: string | null };
type Note = { meeting_id: number; notes: string; updated_by_name: string | null; updated_at: string };
type Action = { id: number; meeting_id: number; meets_on: string; action: string; owner_id: string; owner_name: string | null; due_on: string | null;
  done_at: string | null; done_by_name: string | null; created_by: string | null; created_by_name: string | null };
type Apology = { id: number; meeting_id: number; person_id: string; person_name: string | null; reason: string | null; marked_at: string; marked_by: string | null; marked_by_name: string | null; late: boolean };
type Confirmation = { id: number; meeting_id: number; person_id: string; person_name: string | null; confirmed_at: string; confirmed_by: string | null; confirmed_by_name: string | null };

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
  const [{ data: rows }, { data: noteRows }, { data: actionRows }, { data: apologyRows }, { data: confirmRows }] = await Promise.all([
    supabase.from('v_agenda_items').select('id, meeting_id, person_id, person_name, topic, minutes, notes').in('meeting_id', ids).order('id'),
    supabase.from('v_meeting_notes').select('meeting_id, notes, updated_by_name, updated_at').in('meeting_id', ids),
    supabase.from('v_meeting_actions').select('*').in('meeting_id', ids).order('id'),
    supabase.from('v_meeting_apologies').select('id, meeting_id, person_id, person_name, reason, marked_at, marked_by, marked_by_name, late').in('meeting_id', ids).order('marked_at'),
    supabase.from('v_meeting_confirmations').select('id, meeting_id, person_id, person_name, confirmed_at, confirmed_by, confirmed_by_name').in('meeting_id', ids).order('confirmed_at'),
  ]);
  const items = (rows ?? []) as Item[];
  const notes = new Map(((noteRows ?? []) as Note[]).map((n) => [n.meeting_id, n]));
  const actionsOf = (id: number) => ((actionRows ?? []) as Action[]).filter((a) => a.meeting_id === id);
  const open = sortOpenActions((openRows ?? []) as Action[]);
  const of = (id: number) => items.filter((i) => i.meeting_id === id);
  const apologiesOf = (id: number) => ((apologyRows ?? []) as Apology[]).filter((a) => a.meeting_id === id);
  const away = apologiesOf(m.id);
  const isAway = new Set(away.map((a) => a.person_id));
  const everyone = ((people ?? []) as { id: string; name: string }[]);
  const choices = admin ? everyone : null;
  const mine = of(m.id);
  const total = mine.reduce((t, i) => t + i.minutes, 0);
  // AGD-10: the agenda at a glance: when it starts and ends, who is coming, the running order and each person's minutes
  const times = meetingTimes(m.starts_at, mine.map((i) => i.minutes));
  const speakers = minutesByPerson(mine.filter((i) => !isAway.has(i.person_id)));
  const longest = Math.max(1, ...speakers.map((x) => x.minutes));
  const dayNo = new Date(`${m.meets_on}T00:00:00Z`).getUTCDate();
  const monShort = new Date(`${m.meets_on}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase();
  const daysTo = Math.round((Date.parse(m.meets_on) - Date.parse(today)) / 86400000);
  const canChange = (a: Action) => admin || a.owner_id === me.id || a.created_by === me.id;
  const canRemove = (a: Action) => admin || a.created_by === me.id;
  const due = (a: Action) => {
    const st = actionStatus(a, today);
    if (!a.due_on) return null;
    return <span className={st === 'overdue' ? 'font-medium text-red-600' : st === 'due' ? 'font-medium text-amber-600' : 'text-slate-500'}>
      {st === 'overdue' ? 'Overdue · ' : st === 'due' ? 'Due today · ' : 'Due '}{shortDate(a.due_on)}</span>;
  };

  // AGD-11: everyone's answer: confirmed (when), can't make it (when, why) or no reply yet
  const confirms = (confirmRows ?? []) as Confirmation[];
  const roll = attendance(everyone, confirms.filter((c) => c.meeting_id === m.id), away);
  const confirmedN = roll.filter((r) => r.answer === 'confirmed').length;
  const noReply = roll.filter((r) => r.answer === 'none').length;
  const myRow = roll.find((r) => r.id === me.id);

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
          <Fact label="Attending" value={`${confirmedN} of ${everyone.length}`} note={`confirmed · ${away.length} can't make it · ${noReply} no reply`} />
        </dl>

        {/* AGD-11 AC3: your answer, the two choices side by side; either can be taken back */}
        <section className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
          <h3 className="font-medium">Will you be there?</h3>
          <div className="mb-2 flex flex-wrap items-center gap-x-2 text-sm text-slate-600 dark:text-slate-300">
            {myRow?.answer === 'confirmed' && <>You confirmed on {markedAt(myRow.at!)}. <WithdrawAttendance id={myRow.answerId!} self /></>}
            {myRow?.answer === 'away' && <>You said you can&apos;t make it on {markedAt(myRow.at!)}. <AvailableAgain id={myRow.answerId!} self /></>}
            {(!myRow || myRow.answer === 'none') && <>You haven&apos;t answered yet. Can&apos;t come? Say so by <span className="font-medium text-slate-700 dark:text-slate-200">{noticeBy(m.meets_on, m.starts_at)}</span> (24 hours before). When you answer is recorded.</>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {(myRow?.answer !== 'confirmed' || admin) && <div className="rounded-md bg-emerald-50/60 p-2 dark:bg-emerald-950/30"><AttendForm meetingId={m.id} me={me.id} people={admin ? everyone : null} /></div>}
            {(myRow?.answer !== 'away' || admin) && <div className="rounded-md bg-amber-50/60 p-2 dark:bg-amber-950/30"><UnavailableForm meetingId={m.id} me={me.id} people={admin ? everyone : null} /></div>}
          </div>
        </section>
      </div>

      {/* AGD-11 AC1: the agenda as a paper document that can be printed */}
      <article className="agenda-paper space-y-7">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-800 pb-4 dark:border-slate-300">
          <div>
            <p className="text-xs font-semibold tracking-[0.3em] text-slate-500">AGENDA</p>
            <h2 className="text-2xl font-bold">{m.title || MEETING_NAME}</h2>
            <p className="mt-1 text-sm">{meetingDate(m.meets_on, null)} · {times.start} to about {times.end} (UK time) · {fmtMinutes(total)}</p>
          </div>
          <PrintButton />
        </header>

        {/* AGD-11 AC2 / AGD-10 AC2: who's attending: everyone, with their answer and when they gave it */}
        <section>
          <h3 className="mb-1 text-lg font-semibold">Attendance</h3>
          <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">Who&apos;s attending: {confirmedN} confirmed, {away.length} can&apos;t make it, {noReply} no reply yet.</p>
          <div className="overflow-x-auto"><table className="doc-table min-w-[34rem]">
            <thead><tr><th>Name</th><th>Answer</th><th>When</th><th>Note</th></tr></thead>
            <tbody>
              {roll.map((r) => {
                const apology = r.answer === 'away' ? away.find((a) => a.person_id === r.id) : undefined;
                return (
                  <tr key={r.id}>
                    <td className="font-medium">{r.name}{r.id === me.id ? ' (you)' : ''}</td>
                    <td>
                      {r.answer === 'confirmed' && <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">✓ Confirmed</span>}
                      {r.answer === 'away' && <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Can&apos;t make it</span>}
                      {r.answer === 'none' && <span className="text-xs text-slate-500">No reply yet</span>}
                    </td>
                    <td className="whitespace-nowrap text-slate-600 dark:text-slate-300">{r.at ? markedAt(r.at) : '·'}</td>
                    <td className="text-slate-600 dark:text-slate-300">
                      {r.reason && <span>{r.reason} </span>}
                      {apology && (apology.late
                        ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300">Late notice: less than 24 hours before</span>
                        : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">In good time</span>)}
                      {r.by && <span className="text-xs text-slate-500"> answered by {r.by}</span>}
                      {admin && r.id !== me.id && r.answerId != null && <span className="ml-2 print:hidden">{r.answer === 'confirmed' ? <WithdrawAttendance id={r.answerId} self={false} /> : <AvailableAgain id={r.answerId} self={false} />}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </section>

        {/* AGD-10 AC2: what will be covered, in order, with its start time, who and how long */}
        <section>
          <h3 className="mb-1 text-lg font-semibold">Items</h3>
          <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">What will be covered, in order.</p>
          {mine.length === 0
            ? <p className="border border-dashed border-stone-300 p-4 text-center text-sm text-slate-500 dark:border-slate-700">Nothing on the agenda yet. Add your topic below.</p>
            : (
              <table className="doc-table">
                <thead><tr><th className="w-14">Time</th><th>Item</th><th>Lead</th><th className="text-right">Minutes</th></tr></thead>
                <tbody>
                  {mine.map((i, n) => (
                    <tr key={i.id}>
                      <td className="tabular-nums">
                        <div className="font-semibold">{times.starts[n]}</div>
                        <div className="text-xs text-slate-500">{n + 1} of {mine.length}</div>
                      </td>
                      <td>
                        <div className="font-medium">{i.topic}</div>
                        {i.notes && <p className="whitespace-pre-wrap text-sm text-slate-500">{i.notes}</p>}
                        {(admin || i.person_id === me.id) && <div className="mt-1 print:hidden"><TopicActions item={i} people={choices} /></div>}
                      </td>
                      <td>
                        {i.person_name ?? 'Someone'}{i.person_id === me.id ? ' (you)' : ''}
                        {isAway.has(i.person_id) && <div><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-950 dark:text-amber-300">can&apos;t make it</span></div>}
                      </td>
                      <td className="text-right tabular-nums">{fmtMinutes(i.minutes)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold tabular-nums">{times.end}</td>
                    <td colSpan={2}><span className="text-slate-600 dark:text-slate-300">End</span></td>
                    <td className="text-right font-semibold tabular-nums">{fmtMinutes(total)} in all</td>
                  </tr>
                </tbody>
              </table>
            )}
        </section>

        {/* AGD-10 AC3: how many minutes each person has */}
        <section>
          <h3 className="mb-2 text-lg font-semibold">Minutes per person</h3>
          {speakers.length === 0 ? <p className="text-sm text-slate-500">No one has a topic yet.</p> : (
            <ul className="space-y-1.5">
              {speakers.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_4.5rem] items-center gap-2 text-sm">
                  <span className="truncate">{p.name}{p.id === me.id ? ' (you)' : ''}</span>
                  <span className="h-2.5 rounded-full bg-stone-200 dark:bg-slate-800"><span className="block h-2.5 rounded-full bg-indigo-500" style={{ width: `${Math.round(p.minutes / longest * 100)}%` }} /></span>
                  <span className="text-right tabular-nums">{fmtMinutes(p.minutes)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>

      {/* AGD-10 AC4: adding a topic is one short form under the agenda */}
      <div className="card">
        <details open={mine.length === 0}>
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

      {/* AGD-05/AGD-06/AGD-12: each meeting held reads as minutes; the most recent opens first */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Past meetings: notes and actions</h2>
          {admin && <RecordMeetingForm today={today} />}
        </div>
        {!held.length && <p className="text-sm text-slate-500">No meeting has been held yet. After the meeting, its notes and actions go here{admin ? '; to keep the notes of a meeting held before, use Record an earlier meeting' : ''}.</p>}
        {held.map((p, n) => {
          const its = of(p.id), acts = actionsOf(p.id);
          const left = acts.filter((a) => !a.done_at).length;
          const note = notes.get(p.id);
          return (
            <details key={p.id} open={n === 0} className="group rounded-lg border border-slate-200 dark:border-slate-800">
              <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
                <span className="font-medium">{meetingDate(p.meets_on, p.starts_at)}</span>
                <span className="text-xs text-slate-500">{its.length} topic{its.length === 1 ? '' : 's'}</span>
                <span className="text-xs text-slate-500">{note?.notes.trim() ? 'notes' : 'no notes yet'}</span>
                <span className={`text-xs ${left ? 'font-medium text-amber-700 dark:text-amber-400' : 'text-slate-500'}`}>{acts.length} action{acts.length === 1 ? '' : 's'}{left ? ` (${left} open)` : ''}</span>
              </summary>
              <Minutes meeting={p} items={its} note={note} actions={acts}
                came={confirms.filter((c) => c.meeting_id === p.id)} missed={apologiesOf(p.id)}
                today={today} people={everyone} me={me.id} canChange={canChange} canRemove={canRemove} />
            </details>
          );
        })}
      </div>
    </div>
  );
}

/** AGD-12 AC1: a past meeting as minutes: who came and who couldn't, the agenda, the notes as text, and a table of actions. */
function Minutes({ meeting, items, note, actions, came, missed, today, people, me, canChange, canRemove }: {
  meeting: Meeting; items: Item[]; note: Note | undefined; actions: Action[]; came: Confirmation[]; missed: Apology[];
  today: string; people: { id: string; name: string }[]; me: string; canChange: (a: Action) => boolean; canRemove: (a: Action) => boolean;
}) {
  const label = 'text-xs font-semibold uppercase tracking-wide text-slate-500';
  return (
    <div className="grid gap-5 border-t border-slate-200 px-3 py-4 dark:border-slate-800 md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="space-y-4 text-sm">
        <div>
          <h3 className={label}>Attended</h3>
          {came.length
            ? <ul className="mt-1 space-y-0.5">{came.map((c) => <li key={c.id}>✓ {c.person_name ?? 'Someone'}</li>)}</ul>
            : <p className="mt-1 text-slate-500">No one confirmed beforehand.</p>}
        </div>
        {missed.length > 0 && (
          <div>
            <h3 className={label}>Couldn&apos;t make it</h3>
            <ul className="mt-1 space-y-1">{missed.map((a) => <li key={a.id}><Away a={a} /></li>)}</ul>
          </div>
        )}
        <div>
          <h3 className={label}>Agenda</h3>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            {items.map((i) => <li key={i.id}>{i.topic} <span className="text-slate-500">· {i.person_name ?? 'Someone'} · {fmtMinutes(i.minutes)}</span></li>)}
            {!items.length && <li className="list-none text-slate-500">Nothing was on the agenda.</li>}
          </ol>
        </div>
      </aside>
      <div className="min-w-0 space-y-5">
        <section className="space-y-1">
          <h3 className={label}>Meeting notes</h3>
          <NotesView meetingId={meeting.id} notes={note?.notes ?? ''}
            savedBy={note ? `Last saved by ${note.updated_by_name ?? 'someone'}, ${savedAt(note.updated_at)}` : null} />
        </section>
        <section className="space-y-2">
          <h3 className={label}>Actions agreed</h3>
          {actions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr className="border-b border-slate-200 dark:border-slate-800">
                    <th className="py-1 pr-2 font-medium">Action</th><th className="py-1 pr-2 font-medium">Who</th><th className="py-1 pr-2 font-medium">Due</th><th className="py-1 pr-2 font-medium">Status</th><th />
                  </tr>
                </thead>
                <tbody>
                  {actions.map((a) => {
                    const st = actionStatus(a, today);
                    return (
                      <tr key={a.id} className="border-b border-slate-100 align-top dark:border-slate-800/60">
                        <td style={{ padding: '6px 8px 6px 0' }} className={a.done_at ? 'text-slate-400 line-through' : 'font-medium'}>{a.action}</td>
                        <td style={{ padding: '6px 8px 6px 0' }} className="whitespace-nowrap">{a.owner_name ?? 'Someone'}{a.owner_id === me ? ' (you)' : ''}</td>
                        <td style={{ padding: '6px 8px 6px 0' }} className="whitespace-nowrap text-slate-600 dark:text-slate-300">{a.due_on ? shortDate(a.due_on) : '·'}</td>
                        <td style={{ padding: '6px 8px 6px 0' }} className="whitespace-nowrap">
                          {st === 'done' && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">Done {shortDate(a.done_at!)}{a.done_by_name ? ` by ${a.done_by_name}` : ''}</span>}
                          {st === 'overdue' && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-300">Overdue</span>}
                          {st === 'due' && <span className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Due today</span>}
                          {st === 'open' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">Open</span>}
                        </td>
                        <td style={{ padding: '6px 0' }} className="text-right"><ActionButtons id={a.id} done={!!a.done_at} canChange={canChange(a)} canRemove={canRemove(a)} label={a.action} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-500">No actions were recorded.</p>}
          <AddActionForm meetingId={meeting.id} people={people} me={me} />
        </section>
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
