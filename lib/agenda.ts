// AGD-01..AGD-04: the Agenda tab, for the Caemora Group core meeting (about once a month).

export const MEETING_NAME = 'Caemora Group core meeting';

/** AGD-02 AC2: a topic, and the time needed in whole minutes, 1 to 120. */
export function validateAgendaItem(v: { topic: string; minutes: string }): string | null {
  if (!(v.topic ?? '').trim()) return 'Enter the topic.';
  const m = (v.minutes ?? '').trim();
  if (!/^\d+$/.test(m) || Number(m) < 1 || Number(m) > 120) return 'Time needed is 1 to 120 minutes.';
  return null;
}

export function fmtMinutes(n: number): string {
  const h = Math.floor(n / 60), m = n % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/** AGD-02 AC1: when each topic starts, in order, if the meeting has a start time. */
export function runningTimes(startsAt: string | null, minutes: number[]): (string | null)[] {
  if (!startsAt) return minutes.map(() => null);
  let t = Number(startsAt.slice(0, 2)) * 60 + Number(startsAt.slice(3, 5));
  return minutes.map((m) => { const s = `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; t += m; return s; });
}

/** AGD-01 AC2: "Monday 4 January 2027, 10:30". */
export function meetingDate(iso: string, startsAt: string | null): string {
  const d = new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .replace(',', '');
  return startsAt ? `${d}, ${startsAt.slice(0, 5)}` : d;
}

// ---------------------------------------------------------------- AGD-05..AGD-08: notes and action items

/** AGD-06 AC1: what is to be done and who does it; a due date is optional. */
export function validateAction(v: { action: string; owner: string; due: string }, _today: string): string | null {
  if (!(v.action ?? '').trim()) return 'Enter the action.';
  if (!(v.owner ?? '').trim()) return 'Choose who will do it.';
  if ((v.due ?? '').trim() && !/^\d{4}-\d{2}-\d{2}$/.test(v.due.trim())) return 'Choose a due date from the calendar.';
  return null;
}

export type ActionStatus = 'done' | 'overdue' | 'due' | 'open';
/** AGD-06 AC2 */
export function actionStatus(a: { due_on: string | null; done_at: string | null }, today: string): ActionStatus {
  if (a.done_at) return 'done';
  if (a.due_on && a.due_on < today) return 'overdue';
  if (a.due_on === today) return 'due';
  return 'open';
}

/** AGD-07 AC1: soonest due first; those with no date after, newest meeting first. */
export function sortOpenActions<T extends { id: number; due_on: string | null; meets_on: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    a.due_on && b.due_on ? a.due_on.localeCompare(b.due_on) || a.id - b.id
      : a.due_on ? -1 : b.due_on ? 1 : b.meets_on.localeCompare(a.meets_on) || a.id - b.id);
}

// ---------------------------------------------------------------- AGD-09: "I can't make it"

/** AGD-09 AC2: the latest time to say you can't make it: 24 hours before the start (09:00 UK when no time is set). */
export function noticeBy(meetsOn: string, startsAt: string | null): string {
  const d = new Date(`${meetsOn}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return meetingDate(d.toISOString().slice(0, 10), startsAt ?? '09:00');
}

/** AGD-09 AC1: when it was marked, in UK time. */
export const markedAt = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

// ---------------------------------------------------------------- AGD-10 (23 Dec 2026): the agenda at a glance

/** AGD-10 AC1: the start shown, and the time the meeting ends after every topic (09:00 when no start time is set yet). */
export function meetingTimes(startsAt: string | null, minutes: number[]): { start: string; end: string; assumed: boolean; starts: string[] } {
  const start = (startsAt ?? '09:00').slice(0, 5);
  const all = runningTimes(start, [...minutes, 0]) as string[];
  return { start, end: all[all.length - 1], assumed: !startsAt, starts: all.slice(0, -1) };
}

/** AGD-10 AC3: how many minutes each person has, most first; an attendee with no topic is not listed. */
export function minutesByPerson(items: { person_id: string; person_name: string | null; minutes: number }[]): { id: string; name: string; minutes: number; topics: number }[] {
  const m = new Map<string, { id: string; name: string; minutes: number; topics: number }>();
  for (const i of items) {
    const x = m.get(i.person_id) ?? { id: i.person_id, name: i.person_name ?? 'Someone', minutes: 0, topics: 0 };
    x.minutes += i.minutes; x.topics += 1; m.set(i.person_id, x);
  }
  return [...m.values()].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

/** AGD-10 AC2: who is attending: everyone except those who said they can't make it. */
export function attendees<P extends { id: string }>(people: P[], away: { person_id: string }[]): P[] {
  const out = new Set(away.map((a) => a.person_id));
  return people.filter((p) => !out.has(p.id));
}

// ---------------------------------------------------------------- AGD-11 (24 Dec 2026): attendance

export type Answer = 'confirmed' | 'away' | 'none';
export interface AttendanceRow { id: string; name: string; answer: Answer; at: string | null; reason: string | null; late: boolean; by: string | null; answerId?: number }

/** AGD-11 AC2: everyone with their answer: confirmed (when), can't make it (when, reason, late notice) or no reply yet.
 *  Confirmed first, then can't make it, then no reply; A–Z within each. "by" is who answered for them, if someone else. */
export function attendance(
  people: { id: string; name: string }[],
  confirmed: { id?: number; person_id: string; confirmed_at: string; confirmed_by: string | null; confirmed_by_name: string | null }[],
  away: { id?: number; person_id: string; marked_at: string; reason: string | null; late: boolean; marked_by: string | null; marked_by_name: string | null }[],
): AttendanceRow[] {
  const order: Record<Answer, number> = { confirmed: 0, away: 1, none: 2 };
  const rows = people.map((p): AttendanceRow => {
    const c = confirmed.find((x) => x.person_id === p.id);
    if (c) return { id: p.id, name: p.name, answer: 'confirmed', at: c.confirmed_at, reason: null, late: false, by: c.confirmed_by && c.confirmed_by !== p.id ? c.confirmed_by_name : null, answerId: c.id };
    const a = away.find((x) => x.person_id === p.id);
    if (a) return { id: p.id, name: p.name, answer: 'away', at: a.marked_at, reason: a.reason, late: a.late, by: a.marked_by && a.marked_by !== p.id ? a.marked_by_name : null, answerId: a.id };
    return { id: p.id, name: p.name, answer: 'none', at: null, reason: null, late: false, by: null };
  });
  return rows.sort((a, b) => order[a.answer] - order[b.answer] || a.name.localeCompare(b.name));
}
