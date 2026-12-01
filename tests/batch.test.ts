// 30 Nov 2026: INV-07 (Save next to each count, plus Save all), DSP-05 (custom period for Daily dispatch),
// FLG-04 (related cases for one shipment or invoice dealt with together; no status buttons).
// Clayton's answers: Save all at the top and bottom as well as per row; related = same shipment, or same invoice for
// purchase-line cases; one reference for the whole shipment with each product's own outcome; Reopen stays;
// the past dispatches table follows the chosen period.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISPATCH_PERIODS, dispatchSeries, periodRange, periodTotals, validateCustomPeriod } from '../lib/dispatch.ts';
import { groupCases, relatedCases } from '../lib/cases.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// INV-07 -----------------------------------------------------------------------------------------
test('INV-07 AC1: a Save button on each product row, plus Save all at the top and the bottom', () => {
  const s = read('app/(app)/inventory/count/CountSheet.tsx');
  assert.match(s, /saveOneCount\(/, 'each row saves on its own');
  assert.equal((s.match(/Save all/g) ?? []).length >= 2, true, 'Save all at the top and the bottom');
  assert.match(read('app/(app)/inventory/actions.ts'), /export async function saveOneCount/);
});

// DSP-05 -----------------------------------------------------------------------------------------
test('DSP-05 AC1: a Custom period with From and To dates', () => {
  assert.equal(DISPATCH_PERIODS.at(-1)!.label, 'Custom');
  assert.equal(validateCustomPeriod('', '2026-11-10', '2026-11-30'), 'Choose both dates');
  assert.equal(validateCustomPeriod('2026-11-10', '2026-11-01', '2026-11-30'), "To can't be before From");
  assert.equal(validateCustomPeriod('2026-11-10', '2026-12-01', '2026-11-30'), "To can't be later than today");
  assert.equal(validateCustomPeriod('2026-11-01', '2026-11-10', '2026-11-30'), null);
});

test('DSP-05 AC3: a custom period is compared with the same number of days just before it; long periods are weekly', () => {
  const c = { from: '2026-11-01', to: '2026-11-10' };
  assert.deepEqual(periodRange('custom', '2026-11-30', c), { from: '2026-11-01', to: '2026-11-10', bucket: 'day', prevFrom: '2026-10-22', prevTo: '2026-10-31' });
  assert.equal(periodRange('custom', '2026-11-30', { from: '2026-01-01', to: '2026-11-30' }).bucket, 'week');
  assert.equal(periodRange('custom', '2026-11-30', { from: '2026-09-01', to: '2026-11-30' }).bucket, 'day', '91 days is still daily');
  const rows = [{ day: '2026-11-05', orders: 40, units: 50, note: null }, { day: '2026-10-25', orders: 20, units: 30, note: null }];
  const t = periodTotals(rows, '2026-11-30', 'custom', c);
  assert.deepEqual([t.orders, t.prev.orders, t.change.orders], [40, 20, 100]);
  const s = dispatchSeries(rows, '2026-11-30', 'custom', c);
  assert.equal(s.length, 10);
  assert.equal(s[4].orders, 40);
});

test('DSP-05 AC2: the chart, totals and the past dispatches table all follow the chosen period', () => {
  const panel = read('components/DispatchPanel.tsx');
  assert.match(panel, /type="date"/, 'From and To boxes');
  assert.match(panel, /showEntries/, 'the past dispatches list lives with the period switch');
  const page = read('app/(app)/dispatch/page.tsx');
  assert.match(page, /<DispatchPanel[^>]*showEntries/);
  assert.doesNotMatch(page, /rows\.slice\(0, 30\)/, 'no fixed "last 30 entries" table');
});

// FLG-04 -----------------------------------------------------------------------------------------
const c = (id: number, group_key: string, group_label: string, extra: Record<string, unknown> = {}) =>
  ({ id, group_key, group_label, status: 'open', due_on: '2026-12-05', assigned_to: 'u1', shared: false, staff_ok: true, ...extra });

test('FLG-04 AC4: the Cases list shows one row per shipment or invoice', () => {
  const list = [c(1, 'S9', 'FBA15A'), c(2, 'L4', 'line'), c(3, 'S9', 'FBA15A'), c(4, 'S9', 'FBA15A', { due_on: '2026-12-01' })];
  const g = groupCases(list);
  assert.deepEqual(g.map((x) => [x.label, x.cases.map((y) => y.id)]), [['FBA15A', [1, 3, 4]], ['line', [2]]]);
  assert.equal(g[0].due_on, '2026-12-01', 'the earliest due date of the group');
  assert.match(read('app/(app)/issues/TodoView.tsx'), /groupCases\(/);
  assert.match(read('app/(app)/issues/TodoView.tsx'), /cases`/, 'e.g. "FBA15A · 3 cases"');
});

test('FLG-04 AC1/AC3: a case lists the open cases for the same shipment or invoice; only yours can be ticked', () => {
  const me = 'u1';
  const all = [c(1, 'S9', 'FBA15A'), c(3, 'S9', 'FBA15A'), c(5, 'S9', 'FBA15A', { assigned_to: 'u2' }), c(6, 'S9', 'FBA15A', { status: 'resolved' }), c(7, 'S1', 'other')];
  const r = relatedCases(all[0], all, { id: me, admin: false, staff: true });
  assert.deepEqual(r.mine.map((x) => x.id), [1, 3], 'this case and the other open one assigned to me');
  assert.deepEqual(r.others.map((x) => x.id), [5], 'someone else\'s, listed but not ticked');
  const a = relatedCases(all[0], all, { id: 'admin', admin: true, staff: true });
  assert.deepEqual(a.mine.map((x) => x.id), [1, 3, 5], 'an admin can act on all of them');
});

test('FLG-04 AC2/AC3: one form for the group: one reference, each product\'s outcome, one button', () => {
  const page = read('app/(app)/cases/[id]/page.tsx');
  assert.match(page, /<GroupForm/);
  const forms = read('app/(app)/cases/forms.tsx');
  assert.match(forms, /export function GroupForm/);
  assert.match(forms, /Resolve all/);
  assert.match(read('app/(app)/cases/actions.ts'), /resolve_cases/);
  assert.match(read('app/(app)/cases/actions.ts'), /set_case_reference_many/);
});

test('FLG-04 AC5: no status buttons; Reopen stays on a resolved case', () => {
  const forms = read('app/(app)/cases/forms.tsx');
  assert.doesNotMatch(forms, /mark In progress|Back to Open/);
  assert.match(forms, /Reopen/);
  const page = read('app/(app)/cases/[id]/page.tsx');
  assert.match(page, /c\.status === 'resolved' && <div className="card"><ReopenForm/);
});
