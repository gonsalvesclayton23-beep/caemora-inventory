// PAY-12 (23 Dec 2026): one payment that paid several boxes is shown as one, linked to each of its boxes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupByPayment, type PaymentOfBox } from '../lib/reconciliation';

const pay = (shipment_id: number, on_this_box: number, extra: Partial<PaymentOfBox> = {}): PaymentOfBox => ({
  shipment_id, payment_id: 7, on_this_box, payment_amount: 199023, currency: 'INR', paid_on: '2026-12-13', method: 'Wise',
  reference: '76355848363', boxes_paid: 3, ...extra });
const rows = [{ shipmentId: 1, key: 'a' }, { shipmentId: 2, key: 'b' }, { shipmentId: 9, key: 'x' }, { shipmentId: 3, key: 'c' }];
const recon = readFileSync('app/(app)/reconciliation/page.tsx', 'utf8');
const box = readFileSync('app/(app)/shipments/[id]/page.tsx', 'utf8');

test('PAY-12 AC1: the boxes one payment paid are kept together under it, with what it paid on each', () => {
  const seg = groupByPayment(rows, [pay(1, 70371), pay(2, 61215), pay(3, 67437)]);
  assert.equal(seg.length, 2);
  assert.equal(seg[0].kind, 'payment');
  if (seg[0].kind !== 'payment') return;
  assert.deepEqual(seg[0].rows.map((r) => r.shipmentId), [1, 2, 3]);
  assert.deepEqual(seg[0].shares, [70371, 61215, 67437]);
  assert.equal(seg[0].notOnABox, 0);
  assert.deepEqual(seg[1], { kind: 'box', row: rows[2] });
  // a payment that paid only one box is not a group
  assert.ok(groupByPayment(rows, [pay(1, 500, { payment_id: 8, boxes_paid: 1 })]).every((s) => s.kind === 'box'));
});

test('PAY-12 AC1: the payment is a band with lines down to its boxes and the sum underneath', () => {
  assert.match(recon, /ONE PAYMENT · \{seg\.payment\.boxes_paid\} BOXES/);
  assert.match(recon, /<TreeStart tone="sky" \/>/);
  assert.match(recon, /<TreeBranch tone="sky" last=\{payShare\.last\} \/>/);
  assert.match(recon, /\{m\(seg\.payment\.payment_amount, seg\.payment\.currency\)\}<\/b> = \{seg\.shares\.map/);
});

test('PAY-12 AC2: boxes in another month and money not on a box are said, so the sum always adds up', () => {
  const seg = groupByPayment(rows.slice(0, 2), [pay(1, 70371), pay(2, 61215), pay(3, 67437)])[0];
  assert.equal(seg.kind, 'payment');
  if (seg.kind !== 'payment') return;
  assert.equal(seg.elsewhere, 1);
  assert.equal(seg.elsewhereAmount, 67437);
  const short = groupByPayment(rows, [pay(1, 70000, { payment_amount: 140000 }), pay(2, 60000, { payment_amount: 140000 })])[0];
  assert.equal(short.kind === 'payment' && short.notOnABox, 10000);
  assert.match(recon, /\(other month\)/);
  assert.match(recon, /not on a box/);
});

test('PAY-12 AC3: a box page lists every box the payment paid, linked, with the amount on each', () => {
  assert.match(box, /This one payment of \{money\(d\.payment_amount/);
  assert.match(box, /select\('payment_id, shipment_id, box_label, box_sent_on, on_this_box'\)\.in\('payment_id', multiPay\)/);
  assert.match(box, /href=\{`\/shipments\/\$\{b\.shipment_id\}`\}/);
  assert.match(box, /\(this box\)/);
});

test('PAY-12 AC4: the payments list marks a payment that paid several boxes', () => {
  assert.match(recon, /One payment · \{segments\.find/);
});
