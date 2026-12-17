// UI-08 (24 Dec 2026): a company is always chosen from a list of the companies, by name, never typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { companyOption } from '../components/CompanySelect';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : []; });
const all = [...files('app'), ...files('components')].map((f) => ({ f, s: readFileSync(f, 'utf8') }));

test('UI-08 AC1: no company field is typed: every one is a list (the Products catalogue filter was the last)', () => {
  const typed = all.filter(({ s }) => /<input[^>]*name="(company|company_code|paid_from_company)"(?![^>]*type="hidden")/.test(s)).map(({ f }) => f);
  assert.deepEqual(typed, []);
  assert.match(readFileSync('app/(app)/products/page.tsx', 'utf8'), /<CompanySelect companies=\{companies\} name="company"/);
});

test('UI-08 AC2: every company list shows the company\'s name, the same way everywhere', () => {
  const byCode = all.filter(({ s }) => /value=\{c\.code\}>\{c\.code\}<\/option>/.test(s)).map(({ f }) => f);
  assert.deepEqual(byCode, []);
  assert.equal(companyOption({ code: 'GOE', name: 'Goenche Ltd' }), 'Goenche Ltd');
  assert.equal(companyOption({ code: 'XYZ', name: '' }), 'XYZ');
});
