import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

test('DSH-13 AC1: the Wise rate on the dashboard shows the Wise logo, in Wise green', () => {
  assert.ok(existsSync('public/logos/wise.svg'));
  assert.match(read('public/logos/wise.svg'), /<title>Wise<\/title>/);
  const c = read('components/FxCard.tsx');
  assert.match(c, /<img src="\/logos\/wise\.svg" alt="Wise"/);
  assert.match(c, /bg-\[#9FE870\]/);
  assert.match(c, /Wise rate/, 'still says what the figure is');
  assert.match(read('public/logos/LICENSE.md'), /Wise/);
});

test('DSH-13: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| DSH-13 \|/); assert.match(r, /### DSH-13/); assert.match(g, /DSH-13/);
});
