import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxTone } from '../lib/purchase-groups.ts';

const read = (p: string) => readFileSync(p, 'utf8');

// ---------------------------------------------------------------- UI-07: each box on Purchases stands apart
test('UI-07 AC1: each box header is a shaded band with a coloured edge; neighbouring boxes alternate colours; "Not in a shipment yet" is amber', () => {
  const a = boxTone(0, true), b = boxTone(1, true), c = boxTone(2, true), n = boxTone(3, false);
  assert.notEqual(a.header, b.header, 'Box 3 and the box under it look different');
  assert.equal(a.header, c.header);
  assert.match(a.header, /bg-indigo-/); assert.match(a.edge, /border-l-indigo-/);
  assert.match(b.header, /bg-teal-/); assert.match(b.edge, /border-l-teal-/);
  assert.match(n.header, /bg-amber-/); assert.match(n.edge, /border-l-amber-/);
  for (const t of [a, b, n]) assert.match(t.header, /dark:bg-/, 'shaded in dark mode too');
  const p = read('app/(app)/purchases/page.tsx');
  assert.match(p, /groups\.map\(\(g, gi\) => \{ const tone = boxTone\(gi, !!g\.shipment\);/);
  assert.match(p, /className=\{`card overflow-hidden border-l-4 p-0 \$\{tone\.edge\}`\}/);
  assert.match(p, /<summary className=\{`[^`]*\$\{tone\.header\}`\}>/);
});

test('UI-07: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| UI-07 \|/); assert.match(r, /### UI-07/); assert.match(g, /UI-07/);
});
