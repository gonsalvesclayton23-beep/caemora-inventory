import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

// ---------------------------------------------------------------- MRG-27: Check a margin stands out; Create product is always there
test('MRG-27 AC1: "Check a margin" on Product margins is a coloured (amber) button, not a grey outline', () => {
  assert.match(read('app/globals.css'), /\.btn-accent \{[^}]*bg-amber-500/);
  assert.match(read('app/(app)/margins/page.tsx'), /href="\/margins\/check" className="btn-accent"[^>]*>/);
});

test('MRG-27 AC2: New line shows "Check a margin first" as a coloured button in a highlighted box; the picker\'s offer is a button too', () => {
  const n = read('app/(app)/margins/new/page.tsx');
  assert.match(n, /<Link href=\{`\/margins\/check\?company=\$\{companyCode\}`\} className="btn-accent[^"]*"[^>]*>Check a margin first<\/Link>/);
  assert.match(n, /bg-amber-50/, 'in a highlighted box');
  assert.match(read('components/ProductPicker.tsx'), /<a href=\{checkHref\(q\.trim\(\)\)\} className="btn-accent/);
});

test('MRG-27 AC3: the check always shows "Create product in catalogue" (green once a platform reaches the target; below it, a warning asks to confirm)', () => {
  const f = read('app/(app)/margins/ProductForm.tsx');
  assert.match(f, />Create product in catalogue</);
  assert.match(f, /className=\{`\$\{verdict\.meets \? 'btn-success' : 'btn-accent'\}/);
  assert.match(f, /disabled=\{!isAdminUser \|\| !anyPriced\}/, 'needs a price first; admins only');
  assert.match(f, /if \(!verdict\.meets && !confirm\(`No platform reaches your \$\{settings\.roiTargetPct\}% ROI target\. Add it to the catalogue anyway\?`\)\) return;/);
  assert.match(read('app/globals.css'), /\.btn-success \{[^}]*bg-emerald-600/);
});

test('MRG-27: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| MRG-27 \|/); assert.match(r, /### MRG-27/); assert.match(g, /MRG-27/);
});
