import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { marginVerdict } from '../lib/calculator.ts';
import type { ComparisonRow } from '../lib/margin.ts';

const read = (p: string) => readFileSync(p, 'utf8');
const row = (label: string, roi: number | null, priced = true): ComparisonRow => ({
  channel: 'AMAZON', label, companyCode: 'CMR', companyName: 'Caemora Ltd', state: priced ? 'priced' : 'not_priced', stateLabel: '',
  price: priced ? 10 : null, result: priced ? ({ roi, profit: 1 } as any) : null, fees: null, shippingMisc: null,
  status: { label: '', tone: 'grey' }, best: false, feesNotSetUp: false, lowest: null,
});

// ---------------------------------------------------------------- MRG-26: check a margin before anything goes in the catalogue
test('MRG-26 AC1: Product margins has "Check a margin"; New line sends a product that isn\'t in the catalogue there instead of creating it', () => {
  assert.match(read('app/(app)/margins/page.tsx'), /href="\/margins\/check"[^>]*>(<[^]*?)?Check a margin</);
  const pick = read('app/(app)/margins/new/PickProduct.tsx');
  assert.doesNotMatch(pick, /allowCreate/);
  assert.match(pick, /checkHref=\{\(q\) => `\/margins\/check\?/);
  const picker = read('components/ProductPicker.tsx');
  assert.match(picker, /Check the margin for “\{q\.trim\(\)\}” first/);
  assert.ok(existsSync('app/(app)/margins/check/page.tsx'));
});

test('MRG-26 AC2: the check works out every platform from a name, cost, courier and prices; nothing is saved and no catalogue product is needed', () => {
  const c = read('app/(app)/margins/check/page.tsx');
  assert.match(c, /<ProductForm [^>]*mode="check"/);
  assert.match(c, /name: sp\.name \?\? ''/, 'the name typed on New line comes with it');
  const f = read('app/(app)/margins/ProductForm.tsx');
  assert.match(f, /check \? <p[^>]*>Margin check: nothing is saved/);
  assert.match(f, /if \(!dirty \|\| !canEdit \|\| check\) return;/, 'no "unsaved changes" warning when leaving a check');
});

// Changed by MRG-27 (11 Dec): below target the Create product button is still there but asks to confirm; the verdict text is unchanged
test('MRG-26 AC3: below the ROI target on every platform: says so', () => {
  const v = marginVerdict([row('Amazon FBA', 12.345), row('eBay', -3), row('Etsy', null, false)], 25);
  assert.equal(v.meets, false);
  assert.equal(v.text, 'No platform reaches your 25% ROI target (best: Amazon FBA 12.35%). Nothing has been saved; change the prices to try again, or leave this page.');
  assert.equal(marginVerdict([row('eBay', null, false)], 25).text, 'Enter a selling price on at least one platform to see the margin.');
  assert.equal(marginVerdict([row('eBay', null, false)], 25).meets, false);
});

test('MRG-26 AC4: once a platform reaches the target, an admin can add it to the catalogue and save the line in one step', () => {
  const v = marginVerdict([row('Amazon FBA', 30), row('eBay', 25), row('OnBuy', 10)], 25);
  assert.equal(v.meets, true);
  assert.equal(v.text, 'Amazon FBA and eBay reach your 25% ROI target (best: Amazon FBA 30.00%).');
  const f = read('app/(app)/margins/ProductForm.tsx');
  // Changed by MRG-27: the button ("Create product in catalogue") is always shown; it is green once a platform reaches the target
  assert.match(f, /verdict\.meets \? 'btn-success'/);
  assert.match(f, /createCatalogueProduct\(draft\)/);
  assert.match(f, /confirm\(createNotice\(/, 'the usual notice with the new CAE ID');
  assert.match(f, /<NewProductFields v=\{draft\}/, 'cost, courier, parent and SKUs as on Products catalogue, filled from the check');
});

test('MRG-26: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  assert.match(r, /\| MRG-26 \|/); assert.match(r, /### MRG-26/); assert.match(g, /MRG-26/);
});
