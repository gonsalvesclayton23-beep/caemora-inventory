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
