// SAL-04..SAL-07 (24 Dec 2026): VAT by quarter, as a tab under Sales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { FLAT_RATE_LEAVE_LIMIT, VAT_REGISTRATION_LIMIT, keyDeadlines, quarterEnding, quarters, rolling12, vatQuarters } from '../lib/vat';

const read = (p: string) => readFileSync(p, 'utf8');
const vatPage = 'app/(app)/sales/vat/page.tsx';

test('SAL-04 AC1: a VAT tab under Sales, for those who can see money', () => {
  assert.ok(existsSync(vatPage));
  const tabs = read('app/(app)/sales/SalesTabs.tsx');
  assert.match(tabs, /href="\/sales\/vat"/);
  assert.match(read('app/(app)/sales/page.tsx'), /<SalesTabs /);
  assert.match(read(vatPage), /canViewMoney\(me\)/);
});

test('SAL-04 AC2: each quarter: its months, sales, months entered, VAT due = rate × sales including VAT, due one month and 7 days after', () => {
  const q = quarterEnding(2026, 11);
  assert.deepEqual(q, { end: '2026-12-31', months: ['2026-10-01', '2026-11-01', '2026-12-01'], label: 'Oct to Dec 2026', due: '2027-02-07' });
  assert.equal(quarterEnding(2027, 0).label, 'Nov 2026 to Jan 2027');
  assert.equal(quarterEnding(2027, 1).due, '2027-04-07'); // quarter ending 28 Feb
  const [row] = vatQuarters([{ month: '2026-07-01', amount_gbp: 10000 }, { month: '2026-08-01', amount_gbp: 12000 }, { month: '2026-09-01', amount_gbp: 8000.5 }],
    7.5, [quarterEnding(2026, 8)], '2026-10-01');
  assert.equal(row.sales, 30000.5);
  assert.equal(row.vat, 2250.04);
  assert.equal(row.entered, 3);
  assert.equal(row.due, '2026-11-07');
  const page = read(vatPage);
  for (const h of ['Quarter', 'Sales incl. VAT', 'VAT due', 'Due by', 'Status']) assert.ok(page.includes(`>${h}<`), h);
  assert.match(page, /of 3 months entered/);
});

test('SAL-05 AC1: key deadlines: overdue, due within 14 days, due later, running; paid ones drop off; soonest first', () => {
  const qs = quarters('2026-12-24', 3, 3); // Oct–Dec (running), Jul–Sep (due 7 Nov), Apr–Jun (due 7 Aug)
  assert.deepEqual(qs.map((q) => q.end), ['2026-12-31', '2026-09-30', '2026-06-30']);
  const rows = vatQuarters([], 7.5, qs, '2026-12-24', [{ quarter_end: '2026-06-30', amount_gbp: 100, paid_on: '2026-08-01', reference: null }], '2026-01-01');
  assert.deepEqual(rows.map((r) => r.state), ['running', 'overdue', 'paid']);
  assert.equal(vatQuarters([], 7.5, [quarterEnding(2026, 10)], '2026-12-23')[0].state, 'due'); // due 7 Jan 2027: 15 days away
  assert.equal(vatQuarters([], 7.5, [quarterEnding(2026, 10)], '2026-12-24')[0].state, 'soon'); // 14 days
  const list = keyDeadlines(rows.map((q) => ({ company: 'CMR', q })));
  assert.deepEqual(list.map((i) => i.q.end), ['2026-09-30', '2026-12-31']);
  assert.match(read(vatPage), /Key deadlines/);
});

test('SAL-05 AC2: an admin records a quarter as paid (date, amount, reference); who and when are kept; it can be undone', () => {
  const actions = read('app/(app)/sales/vat/actions.ts');
  assert.match(actions, /from\('vat_payments'\)\.insert/);
  assert.match(actions, /from\('vat_payments'\)\.delete/);
  assert.match(read(vatPage), /recorded_by_name/);
});

test('SAL-06 AC1: quarters follow each company\'s set (Mar/Jun/Sep/Dec by default), changed by an admin', () => {
  assert.deepEqual(quarters('2026-12-24', 1, 1)[0].months, ['2026-11-01', '2026-12-01', '2027-01-01']);
  assert.deepEqual(quarters('2026-12-24', 2, 1)[0].months, ['2026-12-01', '2027-01-01', '2027-02-01']);
  assert.match(read('app/(app)/sales/vat/actions.ts'), /rpc\('set_vat_quarters'/);
});

test('SAL-07 AC1: registration watch: the 12 complete months ending last month against £90,000 (not registered) or £230,000 (Flat Rate)', () => {
  assert.equal(VAT_REGISTRATION_LIMIT, 90000);
  assert.equal(FLAT_RATE_LEAVE_LIMIT, 230000);
  const rows = Array.from({ length: 13 }, (_, i) => ({ month: new Date(Date.UTC(2025, 11 + i, 1)).toISOString().slice(0, 10), amount_gbp: 6500 }));
  const w = rolling12(rows, '2026-12-24', VAT_REGISTRATION_LIMIT);
  assert.equal(w.from, '2025-12-01');
  assert.equal(w.to, '2026-11-01');
  assert.equal(w.total, 78000);
  assert.equal(w.state, 'near'); // 80% or more
  assert.equal(rolling12(rows.map((r) => ({ ...r, amount_gbp: 8000 })), '2026-12-24', VAT_REGISTRATION_LIMIT).state, 'over');
  assert.equal(rolling12(rows.map((r) => ({ ...r, amount_gbp: 1000 })), '2026-12-24', VAT_REGISTRATION_LIMIT).state, 'ok');
  assert.match(read(vatPage), /Registration watch/);
});

test('SAL-05 AC3: a quarter due before go-live with nothing recorded is "not recorded here", not overdue, and not a key deadline', () => {
  const rows = vatQuarters([], 7.5, quarters('2026-12-24', 3, 3), '2026-12-24');
  assert.deepEqual(rows.map((r) => r.state), ['running', 'before', 'before']);
  assert.deepEqual(keyDeadlines(rows.map((q) => ({ company: 'CMR', q }))).map((i) => i.q.end), ['2026-12-31']);
  assert.match(read(vatPage), /Not recorded here/);
});
