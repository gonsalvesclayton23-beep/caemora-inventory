// MRG-31 (23 Dec 2026): Check a margin shows the full breakdown, every % with what it is taken of and the £ it comes to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { receiptLines } from '../lib/calculator.ts';
import { DEFAULT_MARGIN_SETTINGS as S, type PlatformEntry, type ProductCosts } from '../lib/margin.ts';

const costs: ProductCosts = { productCost: 230, productCostCurrency: 'INR', courierCost: 1, courierCurrency: 'GBP', fxRate: 115 };
const fba: PlatformEntry = { channel: 'AMAZON', companyCode: 'CMR', companyName: 'Caemora Ltd', companyVatPct: 20, ownTaxPct: null, sellingPrice: 10, referralPct: 1, fbaFee: 2, promoPerUnit: 0 };
const form = readFileSync('app/(app)/margins/ProductForm.tsx', 'utf8');
const line = (label: string, e: PlatformEntry = fba) => receiptLines(costs, e, S).find((l) => l.label === label)!;

test('MRG-31 AC1: a % fee shows the %, what it is taken of and the amount (1% of £10.00 = £0.10)', () => {
  assert.equal(line('Referral fee').working, '1% of £10.00 selling price = £0.10');
  assert.equal(line('Tax').working, '20% of £10.00 selling price = £2.00');
  assert.match(line('VAT on referral fee').working!, /% of £0\.10 referral fee = /);
  assert.match(line('VAT on FBA fee').working!, /% of £2\.00 FBA fee = /);
  // a £ fee says it was entered as it is
  assert.equal(line('FBA fee').working, '£2.00 as entered');
  // eBay, Shopify: the same
  const ebay = receiptLines(costs, { ...fba, channel: 'EBAY', categoryPct: 2, adPct: 5 }, S);
  assert.equal(ebay.find((l) => l.label === 'Category fee')!.working, '2% of £10.00 selling price = £0.20');
  assert.equal(ebay.find((l) => l.label === 'Ads')!.working, '5% of £10.00 selling price = £0.50');
});

test('MRG-31 AC2: the landed cost is shown in its parts: product cost (₹ to £ at the rate) and courier', () => {
  assert.equal(line('Product cost').working, '₹230 ÷ 115 (₹ to £) = £2.00');
  assert.equal(line('Courier to the UK').working, '£1.00 as entered');
  assert.equal(line('Landed cost').text, '£3.00');
});

test('MRG-31 AC3: profit and ROI say how they are worked out', () => {
  const lines = receiptLines(costs, fba, S);
  const fin = lines.find((l) => l.label === 'Final cost')!.text;
  assert.equal(line('PROFIT').working, `£10.00 selling price − ${fin} final cost`);
  assert.match(line('ROI').working!, /profit ÷ £3\.00 landed cost$/);
});

test('MRG-31 AC4: on Check a margin the breakdown is open with each working under its line', () => {
  assert.match(form, /<details className="calc-receipt" open=\{check \|\| undefined\}>/);
  assert.match(form, /\{check \? '▾ Full breakdown' : '▸ Receipt'\}/);
  assert.match(form, /\{check && l\.working && <div data-working/);
});
