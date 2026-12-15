// AGD-10 (23 Dec 2026): the Agenda tab, simple: when it starts and ends, who is coming, what is covered and each person's minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attendees, meetingTimes, minutesByPerson } from '../lib/agenda.ts';

const page = readFileSync('app/(app)/agenda/page.tsx', 'utf8');

test('AGD-10 AC1: the meeting card shows the start, the end after every topic, the length and who is attending', () => {
  assert.deepEqual(meetingTimes('10:30:00', [15, 20, 10]), { start: '10:30', end: '11:15', assumed: false, starts: ['10:30', '10:45', '11:05'] });
  // no start time yet: 09:00 is shown, and said to be assumed
  const t = meetingTimes(null, [30]);
  assert.equal(t.start, '09:00'); assert.equal(t.end, '09:30'); assert.equal(t.assumed, true);
  for (const l of ['label="Starts"', 'label="Ends about"', 'label="Length"', 'label="Attending"']) assert.ok(page.includes(l), l);
  assert.match(page, /not set yet, 09:00 assumed/);
});

test('AGD-10 AC2: what will be covered is a running order: start time, topic, who, minutes, and the end', () => {
  assert.match(page, /What will be covered/);
  assert.match(page, /\{times\.starts\[n\]\}/);
  assert.match(page, /\{n \+ 1\} of \{mine\.length\}/);
  assert.match(page, /<span className="text-slate-600 dark:text-slate-300">End<\/span>/);
  // who is attending: everyone but those who can't make it
  const people = [{ id: 'a', name: 'Clayton' }, { id: 'b', name: 'Tanvi' }, { id: 'c', name: 'Dee' }];
  assert.deepEqual(attendees(people, [{ person_id: 'b' }]).map((p) => p.name), ['Clayton', 'Dee']);
  assert.match(page, /Who&apos;s attending/);
});

test('AGD-10 AC3: minutes per person, most first, adding up each person\'s topics', () => {
  const r = minutesByPerson([
    { person_id: 'a', person_name: 'Clayton', minutes: 10 }, { person_id: 'b', person_name: 'Tanvi', minutes: 25 },
    { person_id: 'a', person_name: 'Clayton', minutes: 5 }]);
  assert.deepEqual(r.map((x) => [x.name, x.minutes, x.topics]), [['Tanvi', 25, 1], ['Clayton', 15, 2]]);
  assert.match(page, /Minutes per person/);
});

test('AGD-10 AC4: adding a topic is one short form under the agenda (open when nothing is on it)', () => {
  assert.match(page, /<summary[^>]*>\+ Add a topic<\/summary>/);
  assert.match(page, /open=\{mine\.length === 0\}/);
  // open actions and past meetings stay below, unchanged
  assert.ok(page.indexOf('+ Add a topic') < page.indexOf('Open actions') && page.indexOf('Open actions') < page.indexOf('Past meetings: notes and actions'));
});
