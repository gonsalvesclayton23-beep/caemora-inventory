'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { Result } from '@/lib/data';
import { changeMeeting, removeAgendaItem, saveAgendaItem } from './actions';

const Msg = ({ s }: { s: Result | null }) =>
  s?.error ? <span className="text-sm text-red-600">{s.error}</span> : s?.ok ? <span className="text-sm text-emerald-600">{s.status ?? 'Saved.'}</span> : null;
const ghost = 'btn-ghost border border-slate-300 dark:border-slate-700';
type Person = { id: string; name: string };

/** AGD-04 AC2: an admin changes the date and (optional) start time of the meeting. */
export function MeetingForm({ id, meetsOn, startsAt, today }: { id: number; meetsOn: string; startsAt: string | null; today: string }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState(async (p: Result | null, f: FormData) => {
    const r = await changeMeeting(p, f);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  if (!open) return <span className="flex items-center gap-2"><button type="button" className={ghost} onClick={() => setOpen(true)}>Change date</button><Msg s={s} /></span>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <label><span className="label">Date</span><input type="date" name="meets_on" defaultValue={meetsOn} min={today} className="input" required /></label>
      <label><span className="label">Start time (optional)</span><input type="time" name="starts_at" defaultValue={startsAt?.slice(0, 5) ?? ''} className="input" /></label>
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      <button type="button" className={ghost} onClick={() => setOpen(false)}>Cancel</button>
      <Msg s={s} />
    </form>
  );
}

function PersonField({ people, value }: { people: Person[] | null; value: string }) {
  // AGD-02 AC3: admins choose whose topic it is; everyone else adds their own (the database checks this too)
  if (!people) return null;
  return (
    <label><span className="label">Name</span>
      <select name="person_id" defaultValue={value} className="input" required>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}

/** AGD-02 AC1: put a topic on the agenda: name, topic, time needed, notes. */
export function AddTopicForm({ meetingId, me, people }: { meetingId: number; me: Person; people: Person[] | null }) {
  const ref = useRef<HTMLFormElement>(null);
  const [s, action, pending] = useActionState(saveAgendaItem, null);
  useEffect(() => { if (s?.ok) ref.current?.reset(); }, [s]);
  return (
    <form ref={ref} action={action} className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_8rem]">
      <input type="hidden" name="meeting_id" value={meetingId} />
      {people ? <PersonField people={people} value={me.id} />
        : <div><span className="label">Name</span><div className="input bg-slate-50 dark:bg-slate-800">{me.name}</div></div>}
      <label><span className="label">Topic *</span><input name="topic" className="input" placeholder="What you will talk about" required maxLength={300} /></label>
      <label><span className="label">Time needed (min) *</span><input name="minutes" type="number" min={1} max={120} step={1} inputMode="numeric" placeholder="10" className="input" required /></label>
      <label className="sm:col-span-3"><span className="label">Notes (optional)</span><input name="notes" className="input" placeholder="Anything to read beforehand, who else should join" maxLength={1000} /></label>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button className="btn" disabled={pending}>{pending ? 'Adding…' : '+ Add to the agenda'}</button>
        <Msg s={s} />
      </div>
    </form>
  );
}

/** AGD-03 AC1: change or remove a topic (your own; admins any), until the meeting has taken place. */
export function TopicActions({ item, people }: { item: { id: number; person_id: string; topic: string; minutes: number; notes: string | null }; people: Person[] | null }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState(async (p: Result | null, f: FormData) => {
    const r = await saveAgendaItem(p, f);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  const [rs, remove, removing] = useActionState(removeAgendaItem, null);
  if (!open) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <button type="button" className="text-sm text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setOpen(true)}>Change</button>
        <form action={remove} onSubmit={(e) => { if (!confirm(`Remove "${item.topic}" from the agenda?`)) e.preventDefault(); }}>
          <input type="hidden" name="id" value={item.id} />
          <button className="text-sm text-red-600 hover:underline" disabled={removing}>{removing ? 'Removing…' : 'Remove'}</button>
        </form>
        <Msg s={s ?? rs} />
      </span>
    );
  }
  return (
    <form action={action} className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_8rem]">
      <input type="hidden" name="id" value={item.id} />
      {people ? <PersonField people={people} value={item.person_id} /> : <span />}
      <label><span className="label">Topic</span><input name="topic" defaultValue={item.topic} className="input" required maxLength={300} /></label>
      <label><span className="label">Time needed (min)</span><input name="minutes" type="number" min={1} max={120} defaultValue={item.minutes} className="input" required /></label>
      <label className="sm:col-span-3"><span className="label">Notes</span><input name="notes" defaultValue={item.notes ?? ''} className="input" maxLength={1000} /></label>
      <div className="flex items-center gap-2 sm:col-span-3">
        <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className={ghost} onClick={() => setOpen(false)}>Cancel</button>
        <Msg s={s} />
      </div>
    </form>
  );
}
