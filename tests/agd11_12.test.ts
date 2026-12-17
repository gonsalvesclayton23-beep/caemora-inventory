// AGD-11 (24 Dec 2026): the agenda as a paper document, with a clear attendance list (who confirmed and when);
// AGD-12: past meetings as tidy minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { attendance } from '../lib/agenda';

const page = readFileSync('app/(app)/agenda/page.tsx', 'utf8');
const forms = readFileSync('app/(app)/agenda/forms.tsx', 'utf8');
const actions = readFileSync('app/(app)/agenda/actions.ts', 'utf8');
const css = readFileSync('app/globals.css', 'utf8');

test('AGD-11 AC1: the agenda is a paper document: heading, date, time, attendance, items with times, who leads and minutes', () => {
  assert.match(page, /className="agenda-paper/);
  assert.match(css, /\.agenda-paper \{/);
  assert.match(page, /AGENDA/);
  for (const h of ['Attendance', 'Items', 'Lead', 'Minutes']) assert.ok(page.includes(`>${h}<`), h);
  // it can be printed (only the paper is printed)
  assert.match(forms, /window\.print\(\)/);
  assert.match(css, /@media print/);
});

test('AGD-11 AC2: everyone is listed: confirmed (when), can\'t make it (when, reason) or no reply yet', () => {
  const people = [{ id: 'a', name: 'Clayton' }, { id: 'b', name: 'Tanvi' }, { id: 'c', name: 'Dee' }, { id: 'd', name: 'Shalini' }];
  const rows = attendance(people,
    [{ person_id: 'a', confirmed_at: '2026-12-20T10:00:00Z', confirmed_by: 'a', confirmed_by_name: 'Clayton' }],
    [{ person_id: 'd', marked_at: '2026-12-19T09:00:00Z', reason: 'On leave', late: false, marked_by: 'd', marked_by_name: 'Shalini' }]);
  assert.deepEqual(rows.map((r) => [r.name, r.answer]), [['Clayton', 'confirmed'], ['Shalini', 'away'], ['Dee', 'none'], ['Tanvi', 'none']]);
  assert.equal(rows[0].at, '2026-12-20T10:00:00Z');
  assert.equal(rows[1].reason, 'On leave');
  assert.match(page, /v_meeting_confirmations/);
  assert.match(page, /No reply yet/);
  assert.match(page, /Confirmed/);
});

test('AGD-11 AC3: "I\'ll attend" and "I can\'t make it" side by side; either can be taken back; admins answer for someone', () => {
  assert.match(forms, /export function AttendForm/);
  assert.match(forms, /I&apos;ll attend/);
  assert.match(actions, /from\('meeting_confirmations'\)\.insert/);
  assert.match(actions, /from\('meeting_confirmations'\)\.delete/);
  assert.match(page, /<AttendForm /);
  assert.match(page, /<UnavailableForm /);
});

test('AGD-12 AC1: a past meeting reads as minutes: who attended, the agenda, the notes as text, and a table of actions', () => {
  assert.match(page, /function Minutes/);
  assert.match(page, /<NotesView /);
  assert.match(forms, /whitespace-pre-wrap/);
  assert.match(forms, /Edit notes/);
  for (const h of ['Action', 'Who', 'Due', 'Status']) assert.ok(page.includes(`>${h}<`), h);
  assert.match(page, /Past meetings: notes and actions/);
});
