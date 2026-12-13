import { getProfile, isAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { UK_TZ } from '@/lib/tz';
import { MEETING_NAME, fmtMinutes, meetingDate, runningTimes } from '@/lib/agenda';
import { AddTopicForm, MeetingForm, TopicActions } from './forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Agenda' };

type Item = { id: number; meeting_id: number; person_id: string; person_name: string | null; topic: string; minutes: number; notes: string | null };
type Meeting = { id: number; title: string; meets_on: string; starts_at: string | null };

/** AGD-01..AGD-04: the Caemora Group core meeting (about once a month). Everyone puts their topics on the next meeting's
 *  agenda with the time they need; admins change the date. Past meetings keep their agendas. */
export default async function AgendaPage() {
  const me = await getProfile();
  const admin = isAdmin(me);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: UK_TZ }).format(new Date());
  const supabase = await createClient();
  // AGD-04 AC1: the next meeting (made one month after the last one if no date is set yet)
  const { data: nextId, error } = await supabase.rpc('next_meeting');
  if (error || nextId == null) return <p className="text-red-600">Could not open the agenda: {error?.message ?? 'no meeting'}</p>;
  const [{ data: meeting }, { data: past }, { data: people }] = await Promise.all([
    supabase.from('meetings').select('id, title, meets_on, starts_at').eq('id', nextId).single(),
    supabase.from('meetings').select('id, title, meets_on, starts_at').lt('meets_on', today).order('meets_on', { ascending: false }).limit(12),
    admin ? supabase.from('profiles').select('id, full_name').eq('active', true).order('full_name') : Promise.resolve({ data: null }),
  ]);
  const m = meeting as Meeting;
  const ids = [m.id, ...((past ?? []) as Meeting[]).map((p) => p.id)];
  const { data: rows } = await supabase.from('v_agenda_items').select('id, meeting_id, person_id, person_name, topic, minutes, notes').in('meeting_id', ids).order('id');
  const items = (rows ?? []) as Item[];
  const of = (id: number) => items.filter((i) => i.meeting_id === id);
  const list = (people ?? null) as { id: string; full_name: string }[] | null;
  const choices = list ? list.map((p) => ({ id: p.id, name: p.full_name })) : null;
  const mine = of(m.id);
  const total = mine.reduce((t, i) => t + i.minutes, 0);
  const starts = runningTimes(m.starts_at, mine.map((i) => i.minutes));
  const daysTo = Math.round((Date.parse(m.meets_on) - Date.parse(today)) / 86400000);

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

      {(past ?? []).length > 0 && (
        <div className="card space-y-2">
          <h2 className="font-medium">Past meetings</h2>
          {((past ?? []) as Meeting[]).map((p) => {
            const its = of(p.id);
            return (
              <details key={p.id} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                <summary className="cursor-pointer">{meetingDate(p.meets_on, p.starts_at)} <span className="text-sm text-slate-500">· {its.length} topic{its.length === 1 ? '' : 's'}{its.length ? ` · ${fmtMinutes(its.reduce((t, i) => t + i.minutes, 0))}` : ''}</span></summary>
                <ol className="mt-2 list-decimal space-y-1 pl-6 text-sm">
                  {its.map((i) => <li key={i.id}><span className="font-medium">{i.topic}</span> · {i.person_name ?? 'Someone'} · {fmtMinutes(i.minutes)}{i.notes ? <span className="text-slate-500"> · {i.notes}</span> : null}</li>)}
                  {!its.length && <li className="list-none text-slate-500">Nothing was on the agenda.</li>}
                </ol>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
