import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { DISPATCH_COMPANIES, parseCompanyDispatch, companyDispatchRows, dayBreakdown, periodTotals } from '../lib/dispatch.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const e = (company_code: string, orders: string, units: string) => ({ company_code, orders, units });

// ---------------------------------------------------------------- DSP-06: entered per company
test('DSP-06 AC1: one line per company, in the usual order (Caemora, ARC, Youdent, Goenche, Goasales, Gentech, Al Store)', () => {
  assert.deepEqual([...DISPATCH_COMPANIES], ['CMR', 'ARC', 'YD', 'GOE', 'GOA', 'GEN', 'ALS']);
  const f = read('app/(app)/dispatch/DispatchForm.tsx');
  assert.match(f, /DISPATCH_COMPANIES\.map/);
  assert.match(f, /Merchant fulfilled orders/);
  assert.match(read('app/(app)/dispatch/actions.ts'), /rpc\('save_dispatch_day'/);
});

test('DSP-06 AC1: a company left blank is not entered (or is cleared); the day total is the sum of the companies', () => {
  const r = parseCompanyDispatch([e('CMR', '20', '30'), e('ARC', ' 10 ', '12'), e('YD', '', ''), e('GOA', '0', '0')]);
  assert.equal(r.error, null);
  assert.deepEqual(r.rows, [
    { company_code: 'CMR', orders: 20, units: 30 }, { company_code: 'ARC', orders: 10, units: 12 },
    { company_code: 'YD', orders: null, units: null }, { company_code: 'GOA', orders: 0, units: 0 }]);
  assert.deepEqual(r.total, { orders: 30, units: 42 });
});

test('DSP-06 AC2: each company needs both figures, whole numbers, units never fewer than orders; at least one company', () => {
  assert.match(parseCompanyDispatch([e('CMR', '20', '')]).error!, /Caemora: enter the number of units/i);
  assert.match(parseCompanyDispatch([e('ARC', '', '5')]).error!, /ARC: enter the number of orders/i);
  assert.match(parseCompanyDispatch([e('YD', '5', '4')]).error!, /Youdent: units can't be fewer than orders/i);
  assert.match(parseCompanyDispatch([e('GOE', '-1', '4')]).error!, /Goenche: enter the number of orders/i);
  assert.match(parseCompanyDispatch([e('CMR', '', ''), e('ARC', '', '')]).error!, /at least one company/);
});

test('DSP-06 AC3: the past dispatches list shows each day split by company', () => {
  const rows = [{ day: '2026-12-08', company_code: 'ARC', orders: 10, units: 12 }, { day: '2026-12-08', company_code: 'CMR', orders: 20, units: 30 }, { day: '2026-12-07', company_code: 'YD', orders: 1, units: 1 }];
  assert.equal(dayBreakdown(rows, '2026-12-08'), 'Caemora 20 · ARC 10');
  assert.equal(dayBreakdown(rows, '2026-12-06'), '');
  assert.match(read('components/DispatchPanel.tsx'), /By company/);
});

// ---------------------------------------------------------------- DSP-07: chart for all companies or one
test('DSP-07 AC1: the chart can show all companies together or one company, with the same periods', () => {
  const rows = [{ day: '2026-12-08', company_code: 'ARC', orders: 10, units: 12 }, { day: '2026-12-08', company_code: 'CMR', orders: 20, units: 30 }, { day: '2026-12-09', company_code: 'CMR', orders: 4, units: 5 }];
  const cmr = companyDispatchRows(rows, 'CMR');
  assert.deepEqual(cmr, [{ day: '2026-12-08', orders: 20, units: 30, note: null }, { day: '2026-12-09', orders: 4, units: 5, note: null }]);
  const t = periodTotals(cmr, '2026-12-10', '30d');
  assert.equal(t.orders, 24); assert.equal(t.units, 35);
  const p = read('components/DispatchPanel.tsx');
  assert.match(p, /All companies/);
  assert.match(p, /companyDispatchRows\(byCompany, company\)/);
  assert.match(read('app/(app)/dispatch/page.tsx'), /v_daily_dispatch_companies/);
});

test('DSP-07 AC2: the dashboard chart stays all companies together', () => {
  assert.match(read('app/(app)/page.tsx'), /<DispatchPanel rows=\{\(dispatchRows \?\? \[\]\) as any\[\]\} today=\{today\} \/>/);
});

test('DSP-06: update file, guide and requirements', () => {
  assert.ok(existsSync('supabase/updates/2026-12-13_dispatch_by_company.sql'));
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['DSP-06', 'DSP-07']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
