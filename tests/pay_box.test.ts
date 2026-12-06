import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupPortions, payAmount, type Portion } from '../lib/payments.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const portion = (o: Partial<Portion>): Portion => ({
  line_id: 1, shipment_id: 10, box_label: 'Box 1', box_sent_on: '2027-09-02', invoice_no: 'PB-1', invoice_date: '2027-09-01', period_month: '2027-09-01',
  product_name: 'Product A', units: 100, goods: 90000, courier: 10000, value: 100000, paid: 0, left_to_pay: 100000, rate_at_entry: 125, ...o,
});

// ---------------------------------------------------------------- PAY-05: pay by box
test('PAY-05 AC1: one row per box (several products in it), plus products not boxed yet; goods, courier and total each', () => {
  const items = groupPortions([
    portion({}),
    portion({ line_id: 2, product_name: 'Product B', units: 50, goods: 45000, courier: 5000, value: 50000, left_to_pay: 50000 }),
    portion({ line_id: 3, shipment_id: 11, box_label: 'Box 2', box_sent_on: '2027-09-03', product_name: 'Product C', units: 200, goods: 180000, courier: 20000, value: 200000, left_to_pay: 200000 }),
    portion({ line_id: 4, shipment_id: null, box_label: null, box_sent_on: null, invoice_no: 'PB-2', product_name: 'Product D', units: 40, goods: 36000, courier: 4000, value: 40000, paid: 40000, left_to_pay: 0 }),
  ]);
  assert.deepEqual(items.map((i) => [i.key, i.label, i.products.length, i.goods, i.courier, i.value, i.status]), [
    ['box:10', 'Box 1', 2, 135000, 15000, 150000, 'unpaid'],
    ['box:11', 'Box 2', 1, 180000, 20000, 200000, 'unpaid'],
    ['line:4', 'Not in a box yet: Product D', 1, 36000, 4000, 40000, 'paid'],
  ]);
  assert.deepEqual(items[0].invoices, ['PB-1']);
  assert.deepEqual(items[0].item, { shipment_id: 10 });
  assert.deepEqual(items[2].item, { line_id: 4 });
});

test('PAY-05 AC2: tick one box and the amount is that box; tick both and it is both', () => {
  const inv = [{ invoice_key: 'box:10', left_to_pay: 100000 }, { invoice_key: 'box:11', left_to_pay: 200000 }];
  assert.equal(payAmount('other', inv, ['box:10'], null), 100000);
  assert.equal(payAmount('other', inv, ['box:10', 'box:11'], null), 300000);
  const page = read('app/(app)/reconciliation/pay/page.tsx');
  assert.match(page, /v_payable_portions/);
  assert.match(page, /groupPortions\(/);
  const form = read('app/(app)/reconciliation/pay/PayForm.tsx');
  for (const s of [/Goods/, /Courier/, /items:/]) assert.match(form, s);
  assert.match(read('app/(app)/reconciliation/pay/actions.ts'), /items/);
});

test('PAY-05 AC3: each box shows Paid / Part paid / Unpaid on Purchases and on the box', () => {
  assert.match(read('app/(app)/purchases/page.tsx'), /v_box_payments/);
  assert.match(read('app/(app)/shipments/[id]/page.tsx'), /v_box_payments/);
});

test('PAY-05 AC4: Reconciliation says what each payment paid for, and how', () => {
  const rec = read('app/(app)/reconciliation/page.tsx');
  assert.match(rec, /v_payment_paid_for/);
  assert.match(rec, /Paid for/);
});

// ---------------------------------------------------------------- PAY-06: payment methods
test('PAY-06 AC1/AC2: "Paid with" is a list (Wise, Trustly, cards, international transfer); admins add a new method there', () => {
  const form = read('app/(app)/reconciliation/pay/PayForm.tsx');
  assert.match(form, /<select[^>]*value=\{v\.method\}/);
  assert.match(form, /\+ New method/);
  assert.match(read('app/(app)/reconciliation/pay/actions.ts'), /export async function addPaymentMethod/);
  assert.match(read('app/(app)/reconciliation/pay/page.tsx'), /payment_methods/);
});

// ---------------------------------------------------------------- PUR-08: goods and courier per product on Purchases
test('PUR-08 AC1: each product in a box shows goods (price × units) and courier (courier × units) as well as the total', () => {
  const p = read('app/(app)/purchases/page.tsx');
  assert.match(p, /<th className="num">Goods<\/th>/);
  assert.match(p, /<th className="num">Courier total<\/th>/);
  assert.match(p, /r\.units \* Number\(r\.line\.unit_price/);
  assert.match(p, /r\.units \* Number\(r\.line\.courier_per_unit/);
});

test('PAY-05/06, PUR-08: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PAY-05', 'PAY-06', 'PUR-08']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(g, new RegExp(id), id); }
});
