// UI-09 (18 Dec 2026): saving a new purchase showed "NEXT_REDIRECT" instead of going back to Purchases (the purchase was saved).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const form = readFileSync('app/(app)/purchases/new/PurchaseForm.tsx', 'utf8');

test('UI-09 AC1: saving a purchase goes back to Purchases: the form passes Next.js\'s redirect on instead of showing it as an error', () => {
  assert.match(form, /import \{ unstable_rethrow \} from 'next\/navigation';/);
  assert.match(form, /catch \(err\) \{[\s\S]*?unstable_rethrow\(err\);\s*setError\(\(err as Error\)\.message\);/);
});

test('UI-09 AC2: a real problem is still shown on the form', () => {
  // Changed 19 Dec 2026 by PUR-24: every problem the server finds is shown, as a list
  assert.match(form, /if \(res\?\.error\) setErrors\(\(res as \{ errors\?: string\[\] \}\)\.errors \?\? \[res\.error\]\);/);
});
