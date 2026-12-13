// AGD-05..AGD-08 (18 Dec 2026): Clayton asked that the notes of each meeting and the action items agreed are kept and can be
// seen under the Agenda tab. The database rules are tested in supabase/tests/meeting_notes.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateAction, actionStatus, sortOpenActions } from '../lib/agenda.ts';
import { AREAS } from '../lib/audit.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const page = () => read('app/(app)/agenda/page.tsx');
const forms = () => read('app/(app)/agenda/forms.tsx');
const actions = () => read('app/(app)/agenda/actions.ts');

test('AGD-05 AC1: each meeting held has its notes, saved with who saved them last', () => {
  assert.match(page(), /Past meetings: notes and actions/);
  assert.match(page(), /v_meeting_notes/);
  assert.match(forms(), /name="notes"/);
  assert.match(actions(), /from\('meeting_notes'\)\.upsert/);
  assert.match(page(), /updated_by_name/);
});

test('AGD-05 AC2: the most recent meeting held opens first; older ones open on a click', () => {
  assert.match(page(), /open=\{n === 0\}/);
});

test('AGD-06 AC1: an action needs what is to be done and who does it; the due date is optional', () => {
  const today = '2026-12-18';
  assert.equal(validateAction({ action: '', owner: 'u1', due: '' }, today), 'Enter the action.');
  assert.equal(validateAction({ action: 'Get quotes', owner: '', due: '' }, today), 'Choose who will do it.');
  assert.equal(validateAction({ action: 'Get quotes', owner: 'u1', due: '18/12/2026' }, today), 'Choose a due date from the calendar.');
  assert.equal(validateAction({ action: 'Get quotes', owner: 'u1', due: '' }, today), null);
  assert.equal(validateAction({ action: 'Get quotes', owner: 'u1', due: '2026-12-31' }, today), null);
  assert.match(page(), /rpc\('meeting_people'\)/, 'anyone can be chosen as the owner');
  assert.match(forms(), /name="owner_id"/);
  assert.match(forms(), /name="due_on"/);
});

test('AGD-06 AC2: done, overdue, due today or open', () => {
  const today = '2026-12-18';
  assert.equal(actionStatus({ due_on: '2026-12-01', done_at: '2026-12-02T10:00:00Z' }, today), 'done');
  assert.equal(actionStatus({ due_on: '2026-12-17', done_at: null }, today), 'overdue');
  assert.equal(actionStatus({ due_on: '2026-12-18', done_at: null }, today), 'due');
  assert.equal(actionStatus({ due_on: '2026-12-20', done_at: null }, today), 'open');
  assert.equal(actionStatus({ due_on: null, done_at: null }, today), 'open');
  assert.match(actions(), /done_at: done \? new Date\(\)\.toISOString\(\) : null/);
});

test('AGD-07 AC1: open actions from every meeting, soonest due first, those with no date last', () => {
  const rows = [
    { id: 1, due_on: null, meets_on: '2026-11-02' }, { id: 2, due_on: '2026-12-30', meets_on: '2026-12-01' },
    { id: 3, due_on: '2026-12-10', meets_on: '2026-11-02' }, { id: 4, due_on: null, meets_on: '2026-12-01' },
  ];
  assert.deepEqual(sortOpenActions(rows).map((r) => r.id), [3, 2, 4, 1]);
  assert.match(page(), /Open actions/);
  assert.match(page(), /\.is\('done_at', null\)/);
});

test('AGD-08 AC1: an admin records a meeting already held, to keep its notes and actions', () => {
  assert.match(forms(), /Record an earlier meeting/);
  assert.match(actions(), /export async function recordMeeting/);
});

test('AGD-05/06: changes are named in the Audit log', () => {
  assert.equal(AREAS.meeting_notes, 'Meeting notes');
  assert.equal(AREAS.meeting_actions, 'Meeting action');
});
