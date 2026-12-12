import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { money, parseAmount } from '../lib/format.ts';
import { fmtCur } from '../lib/supplier.ts';
import { cur } from '../lib/payments.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PAY-09: payments keep their paise and pence
test('PAY-09 AC1: amounts on Purchases, boxes, Pay supplier and Reconciliation show paise/pence and are never rounded off', () => {
  assert.equal(money(12345.67, 'INR'), '₹12,345.67');
  assert.equal(money(12345.6, 'INR'), '₹12,345.60');
  assert.equal(money(12345, 'INR'), '₹12,345', 'whole rupees stay without .00');
  assert.equal(money(4.5, 'GBP'), '£4.50');
  assert.equal(fmtCur(98765.43, 'INR'), '₹98,765.43');
  assert.equal(fmtCur(500, 'INR'), '₹500');
  assert.equal(cur(1234.05, 'INR'), '₹1,234.05');
  assert.equal(money(0.004, 'INR'), '₹0.00');
});

test('PAY-09 AC2: an amount typed with commas or a ₹/£ sign keeps its decimals', () => {
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount(' ₹12,00,000.75 '), 1200000.75);
  assert.equal(parseAmount('£45.5'), 45.5);
  assert.equal(parseAmount(''), null);
  assert.ok(Number.isNaN(parseAmount('abc')));
  assert.match(read('app/(app)/reconciliation/pay/actions.ts'), /parseAmount\(p\.amount\)/);
});
