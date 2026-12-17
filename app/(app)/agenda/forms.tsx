'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { Result } from '@/lib/data';
import { addAction, changeMeeting, confirmAttendance, markAvailable, markUnavailable, recordMeeting, removeAction, removeAgendaItem, saveAgendaItem, saveNotes, setActionDone, withdrawAttendance } from './actions';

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

// ---------------------------------------------------------------- AGD-05..AGD-08: notes and action items

/** AGD-05 AC1: the meeting's notes: anyone signed in writes and saves them. */
export function NotesForm({ meetingId, notes }: { meetingId: number; notes: string }) {
  const [s, action, pending] = useActionState(saveNotes, null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (s?.ok) setDirty(false); }, [s]);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="meeting_id" value={meetingId} />
      <textarea name="notes" defaultValue={notes} rows={Math.min(16, Math.max(5, notes.split('\n').length + 1))} onChange={() => setDirty(true)}
        className="input font-normal leading-relaxed" placeholder="What was discussed and decided" />
      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save notes'}</button>
        {dirty && !pending ? <span className="text-sm text-amber-600">Not saved yet</span> : <Msg s={s} />}
      </div>
    </form>
  );
}

/** AGD-06 AC1: add an action: what, who, by when (optional). */
export function AddActionForm({ meetingId, people, me }: { meetingId: number; people: Person[]; me: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [s, action, pending] = useActionState(addAction, null);
  useEffect(() => { if (s?.ok) ref.current?.reset(); }, [s]);
  return (
    <form ref={ref} action={action} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_10rem_auto] sm:items-end">
      <input type="hidden" name="meeting_id" value={meetingId} />
      <label><span className="label">Action *</span><input name="action" className="input" placeholder="What is to be done" required maxLength={500} /></label>
      <label><span className="label">Who *</span>
        <select name="owner_id" defaultValue={me} className="input" required>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label><span className="label">Due (optional)</span><input type="date" name="due_on" className="input" /></label>
      <button className="btn" disabled={pending}>{pending ? 'Adding…' : '+ Add action'}</button>
      <div className="sm:col-span-4"><Msg s={s} /></div>
    </form>
  );
}

/** AGD-06 AC2: Done / Open again, and Remove (whoever added it, or an admin). */
export function ActionButtons({ id, done, canChange, canRemove, label }: { id: number; done: boolean; canChange: boolean; canRemove: boolean; label: string }) {
  const [s, toggle, pending] = useActionState(setActionDone, null);
  const [rs, remove, removing] = useActionState(removeAction, null);
  return (
    <span className="flex flex-wrap items-center gap-2">
      {canChange && (
        <form action={toggle}>
          <input type="hidden" name="id" value={id} /><input type="hidden" name="done" value={done ? '0' : '1'} />
          <button className={done ? 'text-sm text-slate-500 hover:underline' : 'btn-ghost border border-emerald-500 px-2 py-0.5 text-sm text-emerald-700 dark:text-emerald-400'} disabled={pending}>
            {pending ? '…' : done ? 'Open again' : '✓ Done'}
          </button>
        </form>
      )}
      {canRemove && (
        <form action={remove} onSubmit={(e) => { if (!confirm(`Remove the action "${label}"?`)) e.preventDefault(); }}>
          <input type="hidden" name="id" value={id} />
          <button className="text-sm text-red-600 hover:underline" disabled={removing}>{removing ? 'Removing…' : 'Remove'}</button>
        </form>
      )}
      <Msg s={s?.error ? s : rs?.error ? rs : null} />
    </span>
  );
}

/** AGD-08 AC1: an admin records a meeting already held, to keep its notes and actions. */
export function RecordMeetingForm({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState(async (p: Result | null, f: FormData) => {
    const r = await recordMeeting(p, f);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  if (!open) return <span className="flex items-center gap-2"><button type="button" className={ghost} onClick={() => setOpen(true)}>+ Record an earlier meeting</button><Msg s={s} /></span>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label><span className="label">Date it was held</span><input type="date" name="meets_on" max={today} className="input" required /></label>
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Record'}</button>
      <button type="button" className={ghost} onClick={() => setOpen(false)}>Cancel</button>
      <Msg s={s} />
    </form>
  );
}

// ---------------------------------------------------------------- AGD-09: "I can't make it"

/** AGD-09 AC1/AC4: say you can't make the meeting, with an optional reason. Admins can mark someone else. */
export function UnavailableForm({ meetingId, me, people }: { meetingId: number; me: string; people: Person[] | null }) {
  const [open, setOpen] = useState(false);
  const [s, action, pending] = useActionState(async (p: Result | null, f: FormData) => {
    const r = await markUnavailable(p, f);
    if (r.ok) setOpen(false);
    return r;
  }, null);
  if (!open) return <span className="flex flex-wrap items-center gap-2"><button type="button" className="btn-ghost border border-amber-500 text-amber-700 dark:text-amber-400" onClick={() => setOpen(true)}>I can&apos;t make it</button><Msg s={s} /></span>;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="meeting_id" value={meetingId} />
      {people && (
        <label><span className="label">Who</span>
          <select name="person_id" defaultValue={me} className="input">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
      )}
      <label className="min-w-0 flex-1"><span className="label">Reason (optional)</span><input name="reason" className="input" placeholder="e.g. on leave" maxLength={300} /></label>
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Mark as unavailable'}</button>
      <button type="button" className={ghost} onClick={() => setOpen(false)}>Cancel</button>
      <Msg s={s} />
    </form>
  );
}

/** AGD-09 AC3: take it back. */
export function AvailableAgain({ id, self }: { id: number; self: boolean }) {
  const [s, action, pending] = useActionState(markAvailable, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button className="text-sm text-indigo-600 hover:underline dark:text-indigo-400" disabled={pending}>{pending ? '…' : self ? 'I can make it after all' : 'Can make it after all'}</button>
      <Msg s={s?.error ? s : null} />
    </form>
  );
}

// ---------------------------------------------------------------- AGD-11 / AGD-12

/** AGD-11 AC3: "I'll attend" (admins can confirm for someone else). */
export function AttendForm({ meetingId, me, people }: { meetingId: number; me: string; people: Person[] | null }) {
  const [s, action, pending] = useActionState(confirmAttendance, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="meeting_id" value={meetingId} />
      {people && (
        <label><span className="label">Who</span>
          <select name="person_id" defaultValue={me} className="input">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
      )}
      <button className="btn-success" disabled={pending}>{pending ? 'Saving…' : <>✓ I&apos;ll attend</>}</button>
      <Msg s={s} />
    </form>
  );
}

/** AGD-11 AC3: take a confirmation back. */
export function WithdrawAttendance({ id, self }: { id: number; self: boolean }) {
  const [s, action, pending] = useActionState(withdrawAttendance, null);
  return (
    <form action={action} className="inline-flex items-center gap-2 print:hidden">
      <input type="hidden" name="id" value={id} />
      <button className="text-xs text-indigo-600 hover:underline dark:text-indigo-400" disabled={pending}>{pending ? '…' : self ? 'Take back' : 'Undo'}</button>
      <Msg s={s?.error ? s : null} />
    </form>
  );
}

/** AGD-11 AC1: print the agenda (only the paper is printed). */
export function PrintButton() {
  return <button type="button" className={`${ghost} print:hidden`} onClick={() => window.print()}>Print</button>;
}

/** AGD-12 AC1: the notes read as text; "Edit notes" opens the box. */
export function NotesView({ meetingId, notes, savedBy }: { meetingId: number; notes: string; savedBy: string | null }) {
  const [edit, setEdit] = useState(!notes.trim());
  if (edit) return <div className="space-y-1"><NotesForm meetingId={meetingId} notes={notes} />{notes.trim() && <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setEdit(false)}>Cancel</button>}</div>;
  return (
    <div className="space-y-1">
      <div className="whitespace-pre-wrap rounded-md bg-white/60 p-3 text-sm leading-relaxed dark:bg-slate-950/40">{notes}</div>
      <div className="flex items-center gap-3 text-xs text-slate-500">
        {savedBy && <span>{savedBy}</span>}
        <button type="button" className="text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setEdit(true)}>Edit notes</button>
      </div>
    </div>
  );
}
