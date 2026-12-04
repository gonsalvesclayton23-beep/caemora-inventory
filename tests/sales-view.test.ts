// DSH-08 (5 Dec 2026): the dashboard's sales tiles can show a line chart as well as bars (a switch; Line first, remembered).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linePath } from '../components/salesLine.ts';

const read = (f: string) => readFileSync(f, 'utf8');

test('DSH-08 AC1: a Bars / Line switch on the dashboard sales, opening on Line', () => {
  const v = read('components/SalesView.tsx');
  assert.match(v, /useState<SalesView>\('line'\)/);
  assert.match(v, /'Bars'/);
  assert.match(v, /'Line'/);
  assert.match(v, /localStorage/, 'remembered on this device');
  const d = read('app/(app)/page.tsx');
  assert.match(d, /<SalesViewProvider>/);
  assert.match(d, /<SalesViewSwitch \/>/);
});

test('DSH-08 AC2: every tile (Caemora Group and each company) follows the switch', () => {
  assert.match(read('components/SalesBars.tsx'), /useSalesView\(\)/);
});

test('DSH-08 AC3: the line breaks where a month is not entered (a gap, not £0)', () => {
  const x = (i: number) => i * 10, y = (v: number) => 100 - v;
  assert.deepEqual(linePath([10, 20, null, 30, 40], x, y), ['M0,90L10,80', 'M30,70L40,60']);
  assert.deepEqual(linePath([null, 5], x, y), ['M10,95']);
  assert.deepEqual(linePath([], x, y), []);
});
