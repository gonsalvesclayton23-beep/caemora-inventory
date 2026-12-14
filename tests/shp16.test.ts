import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { byPurchaseNewestFirst, purchasedAt, purchasedLabel } from '../lib/shipmentOrder.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const box = (id: number, created_at: string, lines: (string | null)[]) => ({ id, created_at, purchase_lines: lines.map((t) => ({ purchase_line: { created_at: t } })) });

// ---------------------------------------------------------------- SHP-16 Shipments by purchase date, newest first
test('SHP-16 AC1: boxes are listed by when their purchase was entered, newest first, not by the date sent', () => {
  const sentLateBoughtEarly = box(1, '2026-12-01T09:00:00Z', ['2026-12-01T09:00:00Z']);
  const boughtLast = box(2, '2026-12-02T09:00:00Z', ['2026-12-14T17:20:00Z', '2026-12-10T08:00:00Z']);
  const emptyBox = box(3, '2026-12-05T10:00:00Z', []);
  assert.equal(purchasedAt(boughtLast), '2026-12-14T17:20:00Z', 'the newest purchase line in the box');
  assert.equal(purchasedAt(emptyBox), '2026-12-05T10:00:00Z', 'no products yet: when the box was made');
  assert.deepEqual(byPurchaseNewestFirst([sentLateBoughtEarly, emptyBox, boughtLast]).map((b) => b.id), [2, 3, 1]);
  assert.deepEqual(byPurchaseNewestFirst([box(4, 'x', ['2026-12-01T00:00:00Z']), box(5, 'x', ['2026-12-01T00:00:00Z'])]).map((b) => b.id), [5, 4], 'same time: newer box first');
  const page = read('app/(app)/shipments/page.tsx');
  assert.match(page, /byPurchaseNewestFirst\(\(shipments \?\? \[\]\) as any\[\]\)\.map/);
  assert.match(page, /purchase_line:purchase_lines\(created_at\)/);
  assert.doesNotMatch(page, /\.order\('created_on'/);
});

test('SHP-16 AC2: each card shows clearly when its purchase was entered (UK time), and the date sent stays on it', () => {
  assert.equal(purchasedLabel('2026-12-14T18:20:00Z'), '14 Dec 2026, 18:20');
  assert.equal(purchasedLabel('2026-07-14T17:20:00Z'), '14 Jul 2026, 18:20', 'British Summer Time');
  assert.equal(purchasedLabel(null), 'not recorded');
  const page = read('app/(app)/shipments/page.tsx');
  assert.match(page, /Purchased \{purchasedLabel\(purchasedAt\(s\)\)\}/);
  assert.match(page, /`sent \$\{dateLabel\(s\.created_on\)\}`/);
  assert.match(page, /Newest purchases first/);
});

test('SHP-16: guide and requirements', () => {
  const r = read('docs/requirements.md');
  assert.match(r, /\| SHP-16 \|/); assert.match(r, /### SHP-16/); assert.match(read('docs/how-it-works.md'), /SHP-16/);
});
