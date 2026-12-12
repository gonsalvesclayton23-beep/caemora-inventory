// SAL-01..SAL-03 (29 Nov 2026): a Sales tab for everyone; sales entered by the super admin only, for all seven companies;
// Caemora Group = all seven together (not the same as Caemora Ltd); period switch, comparisons, line chart, yearly totals.
// Clayton's answers: periods Last month, 3, 6, 12 months, This year, Last year, All; Group line always, companies ticked;
// compare with the period before AND the same months last year (dashed); calendar years; Caemora Group tile on top of the dashboard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { dispatchMayOpen } from '../lib/dispatch.ts';
import { GROUP_COMPANIES, GROUP_NAME, SALES_PERIODS, salesPeriod, groupMonth, salesSeries, periodSummary, yearlyTotals } from '../lib/sales.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const r = (company_code: string, month: string, amount_gbp: number) => ({ company_code, month, amount_gbp });

test('SAL-01 AC1: a Sales tab that every role can open', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/sales'), { href: '/sales', label: 'Sales', who: 'all' });
  assert.equal(dispatchMayOpen('/sales'), true, 'Dispatch logins too');
  assert.doesNotMatch(read('app/(app)/sales/page.tsx'), /redirect\(/, 'nobody is sent away');
});

test('SAL-01 AC2: only the super admin enters sales', () => {
  const enter = read('app/(app)/sales/enter/page.tsx');
  assert.match(enter, /if \(!isSuperAdmin\(me\)\) redirect\('\/sales'\)/);
  assert.match(read('app/(app)/sales/page.tsx'), /isSuperAdmin\(me\) && <Link href="\/sales\/enter"/);
});

test('SAL-01 AC3: sales are entered for all seven companies', () => {
  assert.deepEqual([...GROUP_COMPANIES], ['CMR', 'ARC', 'YD', 'GOE', 'GOA', 'GEN', 'ALS']);
  assert.match(read('app/(app)/sales/actions.ts'), /GROUP_COMPANIES/);
});

test('SAL-02 AC1: Caemora Group is the total of all seven companies (Clayton\'s example: 7 × £1,000 = £7,000)', () => {
  assert.equal(GROUP_NAME, 'Caemora Group');
  const rows = GROUP_COMPANIES.map((c) => r(c, '2026-10-01', 1000));
  const g = groupMonth(rows, '2026-10-01');
  assert.equal(g.total, 7000);
  assert.equal(g.entered, 7);
  assert.equal(g.of, 7);
  assert.equal(g.complete, true);
});

test('SAL-02 AC2: a month with companies missing shows the total so far, marked as not complete', () => {
  const g = groupMonth([r('CMR', '2026-10-01', 1200.5), r('ARC', '2026-10-01', 800), r('YD', '2026-09-01', 5)], '2026-10-01');
  assert.equal(g.total, 2000.5);
  assert.equal(g.entered, 2);
  assert.equal(g.complete, false);
  assert.equal(g.label, '2 of 7 entered');
  const none = groupMonth([], '2026-10-01');
  assert.equal(none.total, null, 'nothing entered is a gap, not £0');
});

test('SAL-03 AC1: the period switch', () => {
  // This month was added first by DSH-14 (12 Dec 2026)
  assert.deepEqual(SALES_PERIODS.map((p) => p.label), ['This month', 'Last month', 'Last 3 months', 'Last 6 months', 'Last 12 months', 'This year', 'Last year', 'All']);
  const today = '2026-11-29';
  // complete months only, ending last month
  assert.deepEqual(salesPeriod('last_month', today), { months: ['2026-10-01'], prev: ['2026-09-01'], lastYear: ['2025-10-01'] });
  assert.deepEqual(salesPeriod('3m', today), {
    months: ['2026-08-01', '2026-09-01', '2026-10-01'], prev: ['2026-05-01', '2026-06-01', '2026-07-01'], lastYear: ['2025-08-01', '2025-09-01', '2025-10-01'] });
  // 12 months: the period before IS the same months last year, so it is shown once
  const y = salesPeriod('12m', today);
  assert.equal(y.months.length, 12);
  assert.equal(y.months[0], '2025-11-01');
  assert.equal(y.prev, null);
  assert.equal(y.lastYear![0], '2024-11-01');
  const ty = salesPeriod('this_year', today);
  assert.equal(ty.months[0], '2026-01-01');
  assert.equal(ty.months.at(-1), '2026-11-01', 'this year includes this month so far');
  assert.equal(ty.prev, null);
  assert.deepEqual([ty.lastYear![0], ty.lastYear!.at(-1)], ['2025-01-01', '2025-11-01']);
  const ly = salesPeriod('last_year', today);
  assert.deepEqual([ly.months[0], ly.months.at(-1), ly.months.length], ['2025-01-01', '2025-12-01', 12]);
  assert.deepEqual([ly.lastYear![0], ly.lastYear!.at(-1)], ['2024-01-01', '2024-12-01']);
  const all = salesPeriod('all', today, '2025-03-01');
  assert.deepEqual([all.months[0], all.months.at(-1), all.prev, all.lastYear], ['2025-03-01', '2026-11-01', null, null]);
});

test('SAL-03 AC2: totals for the Group and each company, against the period before and the same months last year', () => {
  const rows = [
    r('CMR', '2026-10-01', 1500), r('ARC', '2026-10-01', 500),          // this period (last month): Group 2,000
    r('CMR', '2026-09-01', 1000), r('ARC', '2026-09-01', 600),          // the month before: Group 1,600
    r('CMR', '2025-10-01', 1000),                                         // October last year: Group 1,000
  ];
  const s = periodSummary(rows, 'last_month', '2026-11-29');
  assert.equal(s.group.total, 2000);
  assert.equal(s.group.prev, 1600);
  assert.equal(s.group.lastYear, 1000);
  assert.equal(s.group.changePrev, 25);
  assert.equal(s.group.changeLastYear, 100);
  assert.equal(s.group.entered, 2);
  assert.equal(s.group.expected, 7);
  const cmr = s.companies.find((c) => c.code === 'CMR')!;
  assert.deepEqual([cmr.total, cmr.changePrev, cmr.changeLastYear], [1500, 50, 50]);
  const arc = s.companies.find((c) => c.code === 'ARC')!;
  assert.equal(arc.changeLastYear, null, 'nothing entered last year: no change shown');
  assert.equal(s.companies.length, 7);
});

test('SAL-03 AC3: the chart: Group line always, companies ticked, last year dashed, a key and a table', () => {
  const s = salesSeries([r('CMR', '2026-10-01', 100), r('CMR', '2025-10-01', 80)], salesPeriod('3m', '2026-11-29'));
  assert.equal(s.length, 3);
  assert.deepEqual(s.at(-1), { month: '2026-10-01', group: 100, entered: 1, lastYearGroup: 80,
    companies: { CMR: 100, ARC: null, YD: null, GOE: null, GOA: null, GEN: null, ALS: null } });
  assert.equal(s[0].group, null);
  const c = read('components/SalesChart.tsx');
  assert.match(c, /Caemora Group/);
  assert.match(c, /strokeDasharray/, 'last year dashed');
  assert.match(c, /type="checkbox"/, 'tick companies to add');
  assert.match(c, /<table/, 'a table of the figures');
  // colour follows the company, never its position in the list
  for (const n of [1, 2, 3, 4, 5, 6, 7]) assert.match(c, new RegExp(`var\\(--series-${n}\\)`));
  assert.match(read('app/globals.css'), /--series-7:/);
});

test('SAL-03 AC4: yearly totals for the Group and each company (calendar years)', () => {
  const rows = [r('CMR', '2025-01-01', 100), r('CMR', '2025-12-01', 50), r('GOE', '2025-06-01', 25), r('CMR', '2026-02-01', 10)];
  const y = yearlyTotals(rows, '2026-11-29');
  assert.deepEqual(y.map((x) => x.year), [2026, 2025]);
  const y25 = y.find((x) => x.year === 2025)!;
  assert.equal(y25.group, 175);
  assert.equal(y25.companies.CMR, 150);
  assert.equal(y25.companies.GOE, 25);
  assert.equal(y25.companies.ARC, null);
  assert.equal(y25.entered, 3);
  assert.equal(y25.expected, 84, '12 months × 7 companies');
  assert.equal(y.find((x) => x.year === 2026)!.expected, 77, 'this year: 11 months so far × 7');
});

test('SAL-02: Caemora Group sits above the company tiles on the dashboard', () => {
  const d = read('app/(app)/page.tsx');
  const group = d.indexOf('GROUP_NAME'), tiles = d.indexOf('salesTilesData.map');
  assert.ok(group > 0 && tiles > group);
});
