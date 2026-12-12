// DSH-14 (12 Dec 2026): "This month" on every chart's period switch: the Dashboard and Daily dispatch chart, Sales and
// Operating costs. This month runs from the 1st to today; it is compared with the same days of last month (dispatch)
// or with last month and the same month last year (Sales and Operating costs, which are monthly figures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISPATCH_PERIODS, dispatchSeries, periodRange, periodTotals } from '../lib/dispatch.ts';
import { SALES_PERIODS, salesPeriod, periodSummary } from '../lib/sales.ts';
import { costSummary } from '../lib/costs.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('DSH-14 AC1: the dispatch chart (Dashboard and Daily dispatch) offers This month, from the 1st to today, a point per day', () => {
  assert.equal(DISPATCH_PERIODS[0].key, 'this_month');
  assert.equal(DISPATCH_PERIODS[0].label, 'This month');
  assert.deepEqual(periodRange('this_month', '2026-12-12'),
    { from: '2026-12-01', to: '2026-12-12', bucket: 'day', prevFrom: '2026-11-01', prevTo: '2026-11-12' }, 'compared with the same days of last month');
  assert.deepEqual(periodRange('this_month', '2026-03-31'),
    { from: '2026-03-01', to: '2026-03-31', bucket: 'day', prevFrom: '2026-02-01', prevTo: '2026-02-28' }, 'a shorter last month stops at its last day');
  assert.deepEqual(periodRange('this_month', '2026-12-01').from, '2026-12-01', 'on the 1st it is just today');
  const rows = [{ day: '2026-12-02', orders: 10, units: 12, note: null }, { day: '2026-11-05', orders: 5, units: 5, note: null },
    { day: '2026-11-20', orders: 99, units: 99, note: null }];
  const series = dispatchSeries(rows, '2026-12-12', 'this_month');
  assert.equal(series.length, 12);
  assert.equal(series[1].orders, 10);
  const t = periodTotals(rows, '2026-12-12', 'this_month');
  assert.equal(t.orders, 10);
  assert.equal(t.prev.orders, 5, 'only 1 to 12 November counts');
  // both the Dashboard and Daily dispatch use the one panel
  assert.match(read('app/(app)/page.tsx'), /<DispatchPanel/);
  assert.match(read('app/(app)/dispatch/page.tsx'), /<DispatchPanel/);
});

test('DSH-14 AC2: Sales offers This month (so far), compared with last month and the same month last year', () => {
  assert.equal(SALES_PERIODS[0].key, 'this_month');
  assert.equal(SALES_PERIODS[0].label, 'This month');
  assert.deepEqual(salesPeriod('this_month', '2026-12-12'), { months: ['2026-12-01'], prev: ['2026-11-01'], lastYear: ['2025-12-01'] });
  const s = periodSummary([{ company_code: 'CMR', month: '2026-12-01', amount_gbp: 150 }, { company_code: 'CMR', month: '2026-11-01', amount_gbp: 100 }], 'this_month', '2026-12-12');
  assert.equal(s.group.total, 150);
  assert.equal(s.group.changePrev, 50);
});

test('DSH-14 AC3: Operating costs offers This month, the same as Sales', () => {
  assert.match(read('components/CostPanel.tsx'), /SALES_PERIODS/);
  const rows = [{ month: '2026-12-01', category: 'rent', category_label: 'Rent', colleague_id: null, colleague_name: null, company_code: 'CMR', amount_gbp: 900 },
    { month: '2026-11-01', category: 'rent', category_label: 'Rent', colleague_id: null, colleague_name: null, company_code: 'CMR', amount_gbp: 800 }];
  const sum = costSummary(rows as any, [], 'this_month', '2026-12-12');
  assert.equal(sum.total, 900);
});

test('DSH-14 AC4: the other choices and the defaults are unchanged', () => {
  assert.deepEqual(DISPATCH_PERIODS.slice(1).map((p) => p.label), ['Last 30 days', 'Last month', 'Last 3 months', 'Last 6 months', 'Last 12 months', 'Custom']);
  assert.deepEqual(SALES_PERIODS.slice(1).map((p) => p.label), ['Last month', 'Last 3 months', 'Last 6 months', 'Last 12 months', 'This year', 'Last year', 'All']);
  assert.match(read('components/DispatchPanel.tsx'), /useState<DispatchPeriod>\('30d'\)/);
  assert.match(read('components/SalesPanel.tsx'), /useState<SalesPeriod>\('12m'\)/);
  assert.match(read('components/CostPanel.tsx'), /useState<SalesPeriod>\('12m'\)/);
});
