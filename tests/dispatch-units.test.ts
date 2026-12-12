// DSP-04 (29 Nov 2026): units alongside orders, two lines, a period switch with totals compared with the period before,
// and "Merchant fulfilled orders" instead of "MFN". Clayton's answers: units required every day; never fewer than orders;
// "Last month" = the previous calendar month; weekly points for 6 and 12 months; compare with the previous period.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { dispatchSeries, periodRange, periodTotals, validateUnits, DISPATCH_PERIODS } from '../lib/dispatch.ts';

test('DSP-04 AC1: units are a whole number and must be entered', () => {
  assert.equal(validateUnits('', '50'), 'Enter the number of units dispatched');
  assert.equal(validateUnits('7.5', '5'), 'Enter the number of units dispatched');
  assert.equal(validateUnits('-1', '0'), 'Enter the number of units dispatched');
  assert.equal(validateUnits('72', '50'), null);
  assert.equal(validateUnits('0', '0'), null);
});

test('DSP-04 AC2: units can never be fewer than orders', () => {
  assert.equal(validateUnits('49', '50'), "Units can't be fewer than orders (each order is at least one unit)");
  assert.equal(validateUnits('50', '50'), null);
});

test('DSP-04 AC3: days entered before units existed show a gap in the units line, not 0', () => {
  const s = dispatchSeries([{ day: '2026-11-27', orders: 140, units: null, note: null }, { day: '2026-11-28', orders: 50, units: 72, note: null }], '2026-11-29');
  assert.deepEqual(s.slice(-3).map((p) => [p.day, p.orders, p.units]), [['2026-11-27', 140, null], ['2026-11-28', 50, 72], ['2026-11-29', null, null]]);
});

test('DSP-04 AC4: two lines in two colours with a key, and a table of the figures', () => {
  const c = readFileSync('components/DispatchChart.tsx', 'utf8');
  assert.match(c, /var\(--series-1\)/);
  assert.match(c, /var\(--series-2\)/);
  assert.match(c, /Orders/);
  assert.match(c, /Units/);
  assert.match(c, /<table/, 'the figures as a table too');
});

test('DSP-04 AC5: the period switch', () => {
  // Custom was added by DSP-05; This month was added first by DSH-14 (12 Dec 2026)
  assert.deepEqual(DISPATCH_PERIODS.map((p) => p.label), ['This month', 'Last 30 days', 'Last month', 'Last 3 months', 'Last 6 months', 'Last 12 months', 'Custom']);
  const today = '2026-11-29';
  assert.deepEqual(periodRange('30d', today), { from: '2026-10-31', to: '2026-11-29', bucket: 'day', prevFrom: '2026-10-01', prevTo: '2026-10-30' });
  // the previous calendar month
  assert.deepEqual(periodRange('last_month', today), { from: '2026-10-01', to: '2026-10-31', bucket: 'day', prevFrom: '2026-09-01', prevTo: '2026-09-30' });
  assert.deepEqual(periodRange('3m', today), { from: '2026-08-30', to: '2026-11-29', bucket: 'day', prevFrom: '2026-05-30', prevTo: '2026-08-29' });
  assert.deepEqual(periodRange('6m', today), { from: '2026-05-30', to: '2026-11-29', bucket: 'week', prevFrom: '2025-11-30', prevTo: '2026-05-29' });
  assert.deepEqual(periodRange('12m', today), { from: '2025-11-30', to: '2026-11-29', bucket: 'week', prevFrom: '2024-11-30', prevTo: '2025-11-29' });
  // last month: one point per day of October
  const oct = dispatchSeries([{ day: '2026-10-05', orders: 40, units: 60, note: null }], today, 'last_month');
  assert.equal(oct.length, 31);
  assert.equal(oct[0].day, '2026-10-01');
  assert.equal(oct[4].orders, 40);
  // 6 and 12 months: one point per week (Monday to Sunday), totals of the days entered; a week with nothing entered is a gap
  const rows = [
    { day: '2026-11-23', orders: 50, units: 70, note: null }, { day: '2026-11-24', orders: 30, units: 40, note: 'late' },
    { day: '2026-11-17', orders: 10, units: null, note: null },
  ];
  const w = dispatchSeries(rows, today, '6m');
  const last = w.at(-1)!;
  assert.equal(last.day, '2026-11-23');
  assert.equal(last.orders, 80);
  assert.equal(last.units, 110);
  assert.equal(last.note, '24 Nov: late');
  const prev = w.at(-2)!;
  assert.equal(prev.day, '2026-11-16');
  assert.equal(prev.orders, 10);
  assert.equal(prev.units, null);
  assert.equal(w.at(-3)!.orders, null);
  assert.ok(w.length >= 26 && w.length <= 28);
});

test('DSP-04 AC6: totals for the period, compared with the previous period of the same length', () => {
  const rows = [
    { day: '2026-11-10', orders: 100, units: 150, note: null }, { day: '2026-11-11', orders: 20, units: null, note: null },
    { day: '2026-10-10', orders: 80, units: 100, note: null },
  ];
  const t = periodTotals(rows, '2026-11-29', '30d');
  assert.equal(t.orders, 120);
  assert.equal(t.units, 150);
  assert.equal(t.unitsPerOrder, 1.5);   // only days with both figures
  assert.equal(t.prev.orders, 80);
  assert.equal(t.prev.units, 100);
  assert.equal(t.change.orders, 50);    // +50%
  assert.equal(t.change.units, 50);
  assert.equal(t.daysEntered, 2);
  const none = periodTotals([], '2026-11-29', '30d');
  assert.equal(none.change.orders, null, 'no change shown when there is nothing to compare with');
  assert.equal(none.unitsPerOrder, null);
});

test('DSP-04 AC8: no "MFN" on any screen; it reads "Merchant fulfilled orders"', () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) && files.push(p); } };
  walk('app'); walk('components');
  for (const f of files) assert.doesNotMatch(readFileSync(f, 'utf8'), /\bMFN\b/, f);
  assert.match(readFileSync('app/(app)/page.tsx', 'utf8'), /Merchant fulfilled orders/);
  assert.match(readFileSync('app/(app)/dispatch/DispatchForm.tsx', 'utf8'), /Merchant fulfilled orders/);
});
