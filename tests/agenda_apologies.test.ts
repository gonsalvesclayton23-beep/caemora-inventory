// AGD-09 (19 Dec 2026): Clayton wants colleagues who can't make a meeting to say so, with when they said it, at least 24 hours
// before. The database records the time and works out late notice (supabase/tests/meeting_apologies.sql).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noticeBy, markedAt } from '../lib/agenda.ts';
import { AREAS } from '../lib/audit.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('AGD-09 AC1: "I can\'t make it" for the next meeting, with an optional reason; the time is recorded, not typed', () => {
  const forms = read('app/(app)/agenda/forms.tsx');
  assert.match(forms, /I can&apos;t make it/);
  assert.match(forms, /name="reason"/);
  assert.doesNotMatch(forms, /name="marked_at"/, 'nobody types the time');
  assert.match(read('app/(app)/agenda/actions.ts'), /from\('meeting_apologies'\)\.insert/);
  assert.equal(markedAt('2026-12-19T14:05:00Z'), '19 Dec 2026, 14:05');
});

test('AGD-09 AC2: say so at least 24 hours before the start (09:00 UK when no time is set); later is late notice', () => {
  assert.equal(noticeBy('2027-01-04', '10:00:00'), 'Sunday 3 January 2027, 10:00');
  assert.equal(noticeBy('2027-01-04', null), 'Sunday 3 January 2027, 09:00');
  assert.equal(noticeBy('2027-03-01', '14:30:00'), 'Sunday 28 February 2027, 14:30');
  const page = read('app/(app)/agenda/page.tsx');
  assert.match(page, /v_meeting_apologies/);
  assert.match(page, /Late notice/);
});

test('AGD-09 AC3: I can make it after all', () => {
  assert.match(read('app/(app)/agenda/forms.tsx'), /I can make it after all/);
  assert.match(read('app/(app)/agenda/actions.ts'), /from\('meeting_apologies'\)\.delete/);
});

test('AGD-09 AC4: admins mark someone else; topics of people who can\'t come are marked; past meetings show who couldn\'t make it', () => {
  const page = read('app/(app)/agenda/page.tsx');
  assert.match(page, /Can&apos;t make it/);
  assert.match(read('app/(app)/agenda/forms.tsx'), /name="person_id"/);
  assert.equal(AREAS.meeting_apologies, 'Meeting: can\'t make it');
});
