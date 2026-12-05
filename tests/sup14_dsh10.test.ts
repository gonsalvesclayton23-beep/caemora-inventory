import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { QUOTES, quoteOfDay } from '../lib/quotes.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- SUP-14: Suppliers and Supplier checks in one tab
test('SUP-14 AC1: one "Suppliers" menu item; "Supplier checks" is no longer separate', () => {
  assert.equal(NAV.filter((n) => n.href.startsWith('/supplier')).map((n) => n.href).join(), '/suppliers');
  assert.equal(NAV.some((n) => n.label === 'Supplier checks'), false);
});

test('SUP-14 AC2: Suppliers has two tabs: Catalogue (everyone) and Supplier checks (admins only)', () => {
  const tabs = read('app/(app)/suppliers/SuppliersTabs.tsx');
  assert.match(tabs, /Catalogue/);
  assert.match(tabs, /Supplier checks/);
  assert.match(tabs, /admin &&/);
  assert.match(read('app/(app)/suppliers/page.tsx'), /<SuppliersTabs/);
  const checks = read('app/(app)/suppliers/checks/page.tsx');
  assert.match(checks, /<SuppliersTabs/);
  assert.match(checks, /isAdmin\(me\)/);
  assert.doesNotMatch(checks, /'\/supplier-checks/);
});

test('SUP-14 AC3: the old address still works (it opens the checks inside Suppliers)', () => {
  const old = read('app/(app)/supplier-checks/page.tsx');
  assert.match(old, /redirect\(`\/suppliers\/checks/);
  assert.equal(existsSync('app/(app)/suppliers/checks/page.tsx'), true);
});

// ---------------------------------------------------------------- DSH-10: a business quote of the day
test('DSH-10 AC1: a list of business-mindset quotes, each with who said it', () => {
  assert.ok(QUOTES.length >= 60, `${QUOTES.length} quotes`);
  for (const q of QUOTES) { assert.ok(q.text.trim().length > 10, q.text); assert.ok(q.by.trim().length > 2, q.text); }
  assert.equal(new Set(QUOTES.map((q) => q.text)).size, QUOTES.length, 'no repeats');
});

test('DSH-10 AC2: one quote a day, the same for everyone all day, a different one the next day', () => {
  assert.deepEqual(quoteOfDay('2027-01-01'), quoteOfDay('2027-01-01'));
  assert.notDeepEqual(quoteOfDay('2027-01-01'), quoteOfDay('2027-01-02'));
  const seen = new Set(Array.from({ length: QUOTES.length }, (_, i) => quoteOfDay(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).text));
  assert.equal(seen.size, QUOTES.length, 'every quote comes round before any repeats');
});

test('DSH-10 AC3: shown on the dashboard for everyone, using the UK date', () => {
  const dash = read('app/(app)/page.tsx');
  assert.match(dash, /quoteOfDay\(today\)/);
  assert.match(dash, /Quote of the day/);
});

test('SUP-14 / DSH-10: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['SUP-14', 'DSH-10']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(g, new RegExp(id)); }
});
