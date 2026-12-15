import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PRD-28 lines and arrows from a parent to its variants
test('PRD-28 AC1: a dot at the parent with a line down, and on each variant a branch across ending in an arrow; the line stops at the last variant', () => {
  const t = read('components/TreeLink.tsx');
  assert.match(t, /export function TreeStart/);
  assert.match(t, /rounded-full/, 'the dot at the parent');
  // Changed 23 Dec 2026 by PAY-12: the lines take a colour (amber for variants, sky blue for one payment's boxes)
  assert.match(t, /export function TreeBranch\(\{ last, at = 18, tone = 'amber' \}/);
  assert.match(t, /style=\{last \? \{ height: at \+ 1 \} : \{ bottom: -1 \}\}/, 'the line runs on past every variant but the last');
  assert.match(t, /<path d="M0 0 L9 5 L0 10 Z"/, 'the arrowhead');
  assert.match(t, /aria-hidden="true"/);
});

test('PRD-28 AC2: Products catalogue draws them when a parent\'s variants are open', () => {
  const c = read('app/(app)/products/CatalogueTable.tsx');
  assert.match(c, /\{!child && open && toggle && <TreeStart \/>\}/);
  assert.match(c, /\{child && <TreeBranch last=\{Boolean\(last\)\} \/>\}/);
  assert.match(c, /last=\{i === variants\.length - 1\}/);
});

test('PRD-28 AC3: a parent\'s page draws the parent with lines and arrows down to each variant', () => {
  const p = read('app/(app)/products/[id]/page.tsx');
  assert.match(p, /<TreeStart at=\{14\} \/>/);
  assert.match(p, /<TreeBranch last=\{i === all\.length - 1\} at=\{14\} \/>/);
  assert.match(p, /\(parent, bought as the single unit\)/);
});

test('PRD-28: guide and requirements', () => {
  const r = read('docs/requirements.md');
  assert.match(r, /\| PRD-28 \|/); assert.match(r, /### PRD-28/); assert.match(read('docs/how-it-works.md'), /PRD-28/);
});
