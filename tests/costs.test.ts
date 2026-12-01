// OPX-01..OPX-03 (1 Dec 2026): Operating costs. Clayton's answers: admins and the super admin see and enter; ₹ at the day's
// rate of the date paid; each cost belongs to a company; categories Salaries, Rent, Subscriptions, Stationery and more;
// "Copy last month" for the regular costs; operating cost as a % of sales, taken from the Sales tab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { validateCost, costSeries, costSummary, yearlyCosts } from '../lib/costs.ts';
import { salesPeriod } from '../lib/sales.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const c = (month: string, category: string, amount_gbp: number, extra: Record<string, unknown> = {}) =>
  ({ month, category, category_label: category[0].toUpperCase() + category.slice(1), colleague_id: null, colleague_name: null, company_code: 'CMR', amount_gbp, ...extra });
const s = (company_code: string, month: string, amount_gbp: number) => ({ company_code, month, amount_gbp });

test('OPX-01 AC1: an "Operating costs" tab for admins and the super admin only', () => {
  assert.deepEqual(NAV.find((n) => n.href === '/costs'), { href: '/costs', label: 'Operating costs', who: 'admin' });
  for (const f of ['app/(app)/costs/page.tsx', 'app/(app)/costs/enter/page.tsx', 'app/(app)/costs/colleagues/page.tsx'])
    assert.match(read(f), /if \(!isAdmin\(me\)\) redirect\('\/'\)/, f);
});

test('OPX-02 AC1/AC2: what a cost needs', () => {
  const ok = { paid_on: '2026-12-06', category: 'rent', colleague: '', company: 'CMR', currency: 'GBP', amount: '900' };
  assert.equal(validateCost(ok), null);
  assert.equal(validateCost({ ...ok, paid_on: '' }), 'Enter the date paid');
  assert.equal(validateCost({ ...ok, category: '' }), 'Choose a category');
  assert.equal(validateCost({ ...ok, company: '' }), 'Choose the company that pays it');
  assert.equal(validateCost({ ...ok, amount: '-5' }), 'Enter the amount, 0 or more');
  assert.equal(validateCost({ ...ok, amount: 'abc' }), 'Enter the amount, 0 or more');
  assert.equal(validateCost({ ...ok, category: 'salaries' }), 'Choose whose salary it is');
  assert.equal(validateCost({ ...ok, category: 'salaries', colleague: '4' }), null);
  assert.equal(validateCost({ ...ok, currency: 'EUR' }), 'Choose £ or ₹');
});

test('OPX-02 AC3: "Copy last month" on the entry page', () => {
  assert.match(read('app/(app)/costs/enter/page.tsx'), /Copy last month/);
  assert.match(read('app/(app)/costs/actions.ts'), /copy_costs_to_month/);
});

const rows = [
  c('2026-10-01', 'salaries', 1000, { colleague_id: 1, colleague_name: 'Priya' }), c('2026-10-01', 'rent', 900),
  c('2026-11-01', 'salaries', 1000, { colleague_id: 1, colleague_name: 'Priya' }), c('2026-11-01', 'salaries', 2100, { colleague_id: 2, colleague_name: 'Sam', company_code: 'ARC' }),
  c('2026-11-01', 'rent', 900), c('2026-11-01', 'stationery', 45.5, { company_code: 'ARC' }),
  c('2025-11-01', 'rent', 800),
];
const sales = [s('CMR', '2026-11-01', 10000), s('ARC', '2026-11-01', 5000), s('CMR', '2026-10-01', 8000)];

test('OPX-03 AC1: the month\'s total is salaries plus every other cost, in £', () => {
  const sum = costSummary(rows, sales, 'last_month', '2026-12-01');
  assert.equal(sum.total, 4045.5);
  assert.equal(sum.salaries, 3100);
  assert.equal(sum.other, 945.5);
});

test('OPX-03 AC2: breakdowns by category, colleague and company, with % of sales from the Sales tab', () => {
  const sum = costSummary(rows, sales, 'last_month', '2026-12-01');
  assert.deepEqual(sum.byCategory.map((x) => [x.label, x.total]), [['Salaries', 3100], ['Rent', 900], ['Stationery', 45.5]], 'biggest first');
  assert.deepEqual(sum.byColleague.map((x) => [x.name, x.total]), [['Sam', 2100], ['Priya', 1000]]);
  assert.deepEqual(sum.byCompany.map((x) => [x.code, x.total, x.sales, x.pctOfSales]), [['ARC', 2145.5, 5000, 42.9], ['CMR', 1900, 10000, 19]]);
  assert.equal(sum.sales, 15000);
  assert.equal(sum.pctOfSales, 27, '£4,045.50 of £15,000 sales');
  // compared with the period before and the same months last year
  assert.equal(sum.prev, 1900);
  assert.equal(sum.changePrev, 113);
  assert.equal(sum.lastYear, 800);
  assert.equal(sum.changeLastYear, 406);
});

test('OPX-03 AC3: the chart: total, salaries, other costs, last year dashed; a month with nothing entered is a gap', () => {
  const pts = costSeries(rows, salesPeriod('3m', '2026-12-01'));
  assert.deepEqual(pts.map((p) => [p.month, p.total, p.salaries, p.other]), [
    ['2026-09-01', null, null, null], ['2026-10-01', 1900, 1000, 900], ['2026-11-01', 4045.5, 3100, 945.5]]);
  assert.equal(pts[2].lastYearTotal, 800);
  const chart = read('components/CostChart.tsx');
  assert.match(chart, /strokeDasharray/);
  assert.match(chart, /var\(--chart-ink\)/);
  assert.match(chart, /<table/);
  const page = read('components/CostPanel.tsx');
  assert.match(page, /SALES_PERIODS/, 'the same period switch as Sales');
});

test('OPX-03 AC4: yearly totals (January to December) with % of sales', () => {
  const y = yearlyCosts(rows, sales);
  assert.deepEqual(y.map((x) => [x.year, x.total, x.sales]), [[2026, 5945.5, 23000], [2025, 800, 0]]);
  assert.equal(y[0].pctOfSales, 25.9);
  assert.equal(y[1].pctOfSales, null, 'no sales entered: no %');
});
