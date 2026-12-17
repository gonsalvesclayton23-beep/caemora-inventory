// SUP-15 (24 Dec 2026): Suppliers shown by where they are: a world map with India, China and the UK, and a card for each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supplierRegions } from '../lib/suppliers';
import { WORLD } from '../lib/worldMap';

const page = readFileSync('app/(app)/suppliers/page.tsx', 'utf8');
const map = readFileSync('components/SupplierMap.tsx', 'utf8');

test('SUP-15 AC1: suppliers counted by country, with their types and purchase lines; no country is its own group', () => {
  const r = supplierRegions([
    { id: 1, country: 'IN', kind: 'manufacturer' }, { id: 2, country: 'IN', kind: 'courier' }, { id: 3, country: 'CN', kind: 'supplier' },
    { id: 4, country: null, kind: 'supplier' },
  ], new Map([[1, 10], [3, 2]]));
  assert.deepEqual(r.map((x) => [x.key, x.count, x.lines]), [['IN', 2, 10], ['CN', 1, 2], ['GB', 0, 0], ['', 1, 0]]);
  assert.equal(r[0].label, 'India'); assert.equal(r[0].flag, '🇮🇳');
  assert.deepEqual(r[0].kinds, [['Courier', 1], ['Manufacturer', 1]]);
  assert.equal(r[3].label, 'Country not set');
});

test('SUP-15 AC2: a world map marks India, China and the UK, each with its number of suppliers', () => {
  for (const k of ['IN', 'CN', 'GB'] as const) {
    assert.ok(WORLD.countries[k].d.length > 20, k);
    assert.ok(WORLD.countries[k].x > 0 && WORLD.countries[k].x < WORLD.width, k);
  }
  // the UK is west of India, which is west of China
  assert.ok(WORLD.countries.GB.x < WORLD.countries.IN.x && WORLD.countries.IN.x < WORLD.countries.CN.x);
  assert.match(map, /WORLD\.land/);
  assert.match(page, /<SupplierMap /);
});

test('SUP-15 AC3: choosing a country (on the map or its card) shows only its suppliers', () => {
  assert.match(map, /<Link key=\{k\} href=\{href\(k\)\}/);
  assert.match(map, /href=\{href\(r\.key \|\| 'none'\)\}/);
  assert.match(page, /\{ country: c \}/);
  assert.match(page, /query = query\.eq\('country', country\)/);
  assert.match(page, /query = query\.is\('country', null\)/);
});
