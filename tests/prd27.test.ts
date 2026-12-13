import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isVariantCode, VARIANT_BADGE, VARIANT_ROW } from '../lib/variants.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PRD-27 variants highlighted in amber
test('PRD-27 AC1: a variant is told apart by its CAE ID (the parent\'s with a letter)', () => {
  assert.equal(isVariantCode('CAE-00001-A'), true);
  assert.equal(isVariantCode('CAE-00047-AB'), true);
  assert.equal(isVariantCode('CAE-00001'), false);
  assert.equal(isVariantCode('OLD-CAE-00123'), false);
  assert.equal(isVariantCode(null), false);
  assert.match(VARIANT_ROW, /bg-amber-50/); assert.match(VARIANT_ROW, /border-l-amber-400/);
  assert.match(VARIANT_BADGE, /bg-amber-100/);
  const c = read('components/CaeCode.tsx');
  assert.match(c, /isVariantCode\(code\)/);
  assert.match(c, /VARIANT_BADGE/);
});

test('PRD-27 AC2: on Products catalogue a variant\'s row, name badge and CAE ID are amber, and so is the ▸ variants button', () => {
  const t = read('app/(app)/products/CatalogueTable.tsx');
  assert.match(t, /<tr className=\{p\.variant_of != null \? VARIANT_ROW : ''\}>/);
  assert.match(t, /<span className=\{`mr-2 \$\{VARIANT_BADGE\}`\}>↳ \{p\.variant_label\}<\/span>/);
  assert.match(t, /<CaeCode code=\{p\.cae_code\} \/>/);
  assert.match(t, /border-amber-300 bg-amber-50/);
});

test('PRD-27 AC3: a variant\'s page says "Variant" in amber; a parent\'s page lists its variants in amber', () => {
  const p = read('app/(app)/products/[id]/page.tsx');
  assert.match(p, /Variant: \{p\.variant_label\}/);
  // Changed 21 Dec 2026 by PRD-28: each variant is an amber box at the end of a connector line from the parent
  assert.match(p, /className=\{`inline-block rounded px-2 py-0\.5 \$\{VARIANT_ROW\}`\}/);
});

test('PRD-27 AC4: everywhere else a CAE ID is shown (Inventory, count sheet, reorder list, searches, product picker) a variant\'s is amber', () => {
  for (const f of ['app/(app)/inventory/page.tsx', 'app/(app)/inventory/count/CountSheet.tsx', 'app/(app)/inventory/reorder/page.tsx']) {
    assert.match(read(f), /<CaeCode code=\{r\.cae_code\} \/>/, f);
    assert.match(read(f), /isVariantCode\(r\.cae_code\) \? VARIANT_ROW/, f);
  }
  assert.match(read('app/(app)/products/CatalogueSearch.tsx'), /<CaeCode code=\{h\.cae_code\} \/>/);
  assert.match(read('components/NewProductFields.tsx'), /<CaeCode code=\{h\.cae_code\} \/>/);
  const pick = read('components/ProductPicker.tsx');
  assert.match(pick, /<CaeCode code=\{value\.cae_code\} \/>/);
  assert.match(pick, /<CaeCode code=\{h\.cae_code\} \/>/);
});

test('PRD-27: guide and requirements', () => {
  const r = read('docs/requirements.md');
  assert.match(r, /\| PRD-27 \|/); assert.match(r, /### PRD-27/); assert.match(read('docs/how-it-works.md'), /PRD-27/);
});
