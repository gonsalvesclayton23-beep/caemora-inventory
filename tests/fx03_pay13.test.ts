// FX-03 / PAY-13 (24 Dec 2026): the monthly Wise rate said £1 = ₹182.47, far from the real rate (about ₹120).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RATE_TOLERANCE, paymentRates, rateCheck } from '../lib/fx';

const read = (p: string) => readFileSync(p, 'utf8');
const card = read('components/FxCard.tsx');
const dash = read('app/(app)/page.tsx');

test('FX-03 AC1: the Wise rate reads "£1 = ₹…" and says where it comes from (payments, or set by hand)', () => {
  assert.match(card, /£1 = ₹\$\{wise\.toFixed\(2\)\}/);
  assert.match(card, /rupee payment/);
  assert.match(card, /set by hand/);
  assert.match(dash, /from\('fx_rates'\)\.select\('inr_per_gbp, source, updated_at'\)/);
});

test('FX-03 AC2: a rate more than 10% from the ECB rate is called out, with the month\'s payments and the odd ones marked', () => {
  assert.equal(RATE_TOLERANCE, 0.10);
  const c = rateCheck(182.47, 120);
  assert.equal(c.wrong, true);
  assert.equal(c.text, '52% above');
  assert.equal(rateCheck(121.5, 120).wrong, false);
  const rows = paymentRates([{ amount: 120000, amount_gbp: 1000 }, { amount: 240000, amount_gbp: 1000 }], 120);
  assert.deepEqual(rows.map((r) => [r.rate, r.odd]), [[120, false], [240, true]]);
  assert.match(card, /doesn&apos;t look right/);
  assert.match(card, /reconciliation\/payments\/\$\{p\.id\}/);
});

test('FX-03 AC3: the month\'s Wise rate follows its payments as they are added or changed (not only on import)', () => {
  const sql = read('supabase/migrations/20261224000059_fx_checks.sql');
  assert.match(sql, /after insert or update or delete on payments\s+for each statement execute function payments_fx_refresh\(\)/);
});

test('PAY-13 AC1: a rupee payment more than 10% from that day\'s ECB rate is refused, saying both rates', () => {
  const sql = read('supabase/migrations/20261224000059_fx_checks.sql');
  assert.match(sql, /more than 10% away from the ECB rate/);
  assert.match(read('app/(app)/reconciliation/pay/PayForm.tsx'), /per £1/);
});
