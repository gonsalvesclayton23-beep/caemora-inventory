import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';

test('UI-06 AC1: the menu runs Dashboard, Sales, Products catalogue, Shipments, then the rest in their previous order', () => {
  assert.deepEqual(NAV.map((n) => n.href), ['/', '/sales', '/products', '/shipments', '/margins', '/costs', '/purchases', '/inventory', '/returns', '/dispatch', '/suppliers', '/issues', '/losses', '/agenda', '/reconciliation', '/audit', '/admin']);   // /agenda added by AGD-01 (17 Dec 2026)
  assert.deepEqual(NAV.slice(0, 4).map((n) => n.label), ['Dashboard', 'Sales', 'Products catalogue', 'Shipments']);
});

test('UI-06 AC2: who sees each tab is unchanged', () => {
  assert.deepEqual(Object.fromEntries(NAV.map((n) => [n.href, n.who])), {
    '/': 'all', '/sales': 'all', '/products': 'all', '/shipments': 'all', '/margins': 'all', '/costs': 'admin', '/purchases': 'all', '/inventory': 'all',
    '/returns': 'all', '/dispatch': 'dispatch', '/suppliers': 'all', '/issues': 'all', '/losses': 'all', '/agenda': 'all', '/reconciliation': 'money',   // /agenda: AGD-01
    '/audit': 'admin', '/admin': 'admin',
  });
});

test('UI-06: guide and requirements', () => {
  const g = readFileSync('docs/how-it-works.md', 'utf8'), r = readFileSync('docs/requirements.md', 'utf8');
  assert.match(r, /\| UI-06 \|/); assert.match(r, /### UI-06/); assert.match(g, /UI-06/);
});
