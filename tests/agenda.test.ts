// AGD-01..AGD-04 (17 Dec 2026): the Agenda tab for the Caemora Group core meeting (about once a month). Everyone signed in
// puts their topics on the next meeting's agenda with the time they need; admins change the date. The database rules
// (who may add, change and move what) are tested in supabase/tests/agenda.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { dispatchMayOpen } from '../lib/dispatch.ts';
import { validateAgendaItem, fmtMinutes, runningTimes, meetingDate, MEETING_NAME } from '../lib/agenda.ts';
import { AREAS as AUDIT_TABLES } from '../lib/audit.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('AGD-01 AC1: an Agenda tab for everyone, Dispatch logins too', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/agenda'), { href: '/agenda', label: 'Agenda', who: 'all' });
  assert.equal(dispatchMayOpen('/agenda'), true);
  assert.equal(MEETING_NAME, 'Caemora Group core meeting');
  const page = read('app/(app)/agenda/page.tsx');
  assert.match(page, /rpc\('next_meeting'\)/, 'it opens on the next meeting');
  assert.match(page, /Past meetings/);
});

test('AGD-01 AC2: the meeting date reads in full, with the time when set', () => {
  assert.equal(meetingDate('2027-01-04', null), 'Monday 4 January 2027');
  assert.equal(meetingDate('2027-01-04', '10:30:00'), 'Monday 4 January 2027, 10:30');
});

test('AGD-02 AC1/AC2: a topic and the time needed (1 to 120 minutes) are required', () => {
  assert.equal(validateAgendaItem({ topic: '', minutes: '10' }), 'Enter the topic.');
  assert.equal(validateAgendaItem({ topic: '  ', minutes: '10' }), 'Enter the topic.');
  for (const m of ['', '0', '121', '7.5', 'ten']) assert.equal(validateAgendaItem({ topic: 'Stock', minutes: m }), 'Time needed is 1 to 120 minutes.', m);
  assert.equal(validateAgendaItem({ topic: 'Stock', minutes: '15' }), null);
  const actions = read('app/(app)/agenda/actions.ts');
  assert.match(actions, /validateAgendaItem/);
});

test('AGD-02 AC1: the total time, and each topic\'s start time when the meeting has one', () => {
  assert.equal(fmtMinutes(45), '45 min');
  assert.equal(fmtMinutes(60), '1 h');
  assert.equal(fmtMinutes(75), '1 h 15 min');
  assert.deepEqual(runningTimes('10:00:00', [10, 20, 5]), ['10:00', '10:10', '10:30']);
  assert.deepEqual(runningTimes(null, [10, 20]), [null, null]);
});

test('AGD-02 AC3 / AGD-03 AC1: admins choose whose topic it is; everyone else adds their own', () => {
  const form = read('app/(app)/agenda/forms.tsx');
  assert.match(form, /name="person_id"/);
  assert.match(read('app/(app)/agenda/page.tsx'), /isAdmin\(me\)/);
});

test('AGD-04 AC2: admins change the date (and optional time)', () => {
  assert.match(read('app/(app)/agenda/actions.ts'), /from\('meetings'\)\.update/);
  assert.match(read('app/(app)/agenda/forms.tsx'), /name="meets_on"/);
});

test('AGD: changes are named in the Audit log', () => {
  assert.equal(AUDIT_TABLES.meetings, 'Meeting');
  assert.equal(AUDIT_TABLES.agenda_items, 'Agenda topic');
});
