// DSP-01..DSP-03 (daily MFN dispatch, 29 Nov 2026) and INV-F1 (invoices inside Purchases), with Clayton's answers:
// a Dispatch login; one total per day for all accounts and platforms; "No invoice attached" for purchases entered from now on,
// with a case for whoever entered it; "Not in a shipment after 14 days" (a setting).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatchSeries, missingDispatchDays, validateOrders, DISPATCH_ALLOWED_PATHS, dispatchMayOpen } from '../lib/dispatch.ts';
import { NAV } from '../lib/nav.ts';

// DSP-01 ---------------------------------------------------------------------------------------
test('DSP-01 AC1: a "Daily dispatch" page for admins, the India team and Dispatch logins', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/dispatch'), { href: '/dispatch', label: 'Daily dispatch', who: 'dispatch' });
});
test('DSP-01 AC2: orders are a whole number, 0 or more', () => {
  for (const bad of ['-1', 'abc', '2.5', '']) assert.equal(validateOrders(bad), 'Enter the number of orders dispatched, 0 or more');
  assert.equal(validateOrders('0'), null);
  assert.equal(validateOrders('143'), null);
});
test('DSP-01 AC3: a Dispatch login can only open the dashboard, Daily dispatch and their account', () => {
  // SAL-01: the Sales tab is for everyone, Dispatch logins included
  // /agenda added by AGD-01 (17 Dec 2026): the Agenda is for every login
  assert.deepEqual(DISPATCH_ALLOWED_PATHS, ['/', '/dispatch', '/sales', '/returns', '/losses', '/agenda', '/account']);
  assert.equal(dispatchMayOpen('/'), true);
  assert.equal(dispatchMayOpen('/dispatch'), true);
  assert.equal(dispatchMayOpen('/account'), true);
  for (const p of ['/purchases', '/inventory', '/margins/3', '/dispatchx', '/audit']) assert.equal(dispatchMayOpen(p), false, p);
});

// DSP-02 ---------------------------------------------------------------------------------------
test('DSP-02 AC1/AC2: the dashboard line: last 30 days, one total per day; a day not entered is a gap, not 0', () => {
  const s = dispatchSeries([{ day: '2026-11-27', orders: 140, note: null }, { day: '2026-11-28', orders: 0, note: 'Saturday, no labels' }], '2026-11-29');
  assert.equal(s.length, 30);
  assert.equal(s[0].day, '2026-10-31');
  assert.deepEqual(s.slice(-3), [
    { day: '2026-11-27', orders: 140, units: null, note: null }, { day: '2026-11-28', orders: 0, units: null, note: 'Saturday, no labels' }, { day: '2026-11-29', orders: null, units: null, note: null },
  ]);
  // DSP-04: the chart now sits inside the panel with the period switch
  assert.match(readFileSync('app/(app)/page.tsx', 'utf8'), /<DispatchPanel/);
  assert.match(readFileSync('components/DispatchPanel.tsx', 'utf8'), /<DispatchChart/);
});

// DSP-03 ---------------------------------------------------------------------------------------
test('DSP-03 AC1: a dispatch day with nothing entered is missed the next day; non-dispatch days are not', () => {
  // Mon–Sat dispatch days; tracking from Mon 23 Nov; today Mon 30 Nov; entered 23–27 Nov
  const entered = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'];
  assert.deepEqual(missingDispatchDays('2026-11-30', [1, 2, 3, 4, 5, 6], entered, '2026-11-23'), ['2026-11-28']);
  assert.deepEqual(missingDispatchDays('2026-11-30', [1, 2, 3, 4, 5, 6, 0], entered, '2026-11-23'), ['2026-11-28', '2026-11-29']);
  assert.deepEqual(missingDispatchDays('2026-11-25', [1, 2, 3, 4, 5, 6], ['2026-11-23'], '2026-11-23'), ['2026-11-24']);
});

// INV-F1 ---------------------------------------------------------------------------------------
test('INV-F1 AC1: no Invoices tab; invoice files open from Purchases', () => {
  assert.equal(NAV.some((n) => n.href === '/invoices'), false);
  assert.match(readFileSync('app/(app)/purchases/page.tsx', 'utf8'), /\/invoices\/file\//);
  assert.match(readFileSync('app/(app)/purchases/[id]/page.tsx', 'utf8'), /Attach invoice/);
});
