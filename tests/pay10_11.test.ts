import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { choiceBoxes, matchPreview, paidHow, paidShare, parsePaymentChange } from '../lib/paymentChange.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const migration = read('supabase/migrations/20261222000055_payment_change_details.sql');

// Clayton's three boxes: ₹67,922 (FY6), ₹61,215 (ZLG9), ₹70,371 (ZVTYXM); ₹67,922 recorded against FY6 only
const portion = (line_id: number, shipment_id: number, box_label: string, box_sent_on: string, value: number, paid: number) =>
  ({ line_id, shipment_id, box_label, box_sent_on, invoice_date: '2026-12-01', period_month: '2026-12-01', product_name: 'x', value, paid });
const portions = [
  portion(1, 10, 'FBA15MZVZFY6', '2026-12-10', 67922, 67922),
  portion(2, 11, 'FBA15MZVZLG9', '2026-12-11', 61215, 0),
  portion(3, 12, 'FBA15MZVTYXM', '2026-12-12', 70371, 0),
  portion(4, 13, 'Old paid box', '2026-11-01', 5000, 5000),   // fully paid by another payment: not offered
];
const boxes = choiceBoxes(portions, [{ line_id: 1, shipment_id: 10, amount: 67922 }]);

// ---------------------------------------------------------------- PAY-10 change a payment and the boxes it pays
test('PAY-10 AC1: a payment lists the boxes it pays (ticked) and those still to pay; its amount, £, date, method and reference change', () => {
  assert.deepEqual(boxes.map((b) => [b.label, b.byThis, b.byOthers, b.available]),
    [['FBA15MZVZFY6', 67922, 0, 67922], ['FBA15MZVZLG9', 0, 0, 61215], ['FBA15MZVTYXM', 0, 0, 70371]]);
  const all = matchPreview(199508, boxes);
  assert.equal(all.matched, 199508); assert.equal(all.notMatched, 0); assert.equal(all.short, 0);
  assert.deepEqual([...all.per.values()], [67922, 61215, 70371]);
  const ok = parsePaymentChange({ amount: '1,99,508', amountGbp: '1,760.40', paidOn: '2026-12-14', method: 'Wise', reference: ' 123456 ', notes: '', reason: '', items: [{ shipment_id: 10 }] }, false);
  assert.ok('row' in ok && ok.row.amount === 199508 && ok.row.amount_gbp === 1760.4 && ok.row.reference === '123456');
  assert.match(migration, /create or replace function update_payment\(p_id bigint, p jsonb\)/);
  assert.match(migration, /delete from payment_allocations where payment_id = pay\.id;/);
  const page = read('app/(app)/reconciliation/payments/[id]/page.tsx');
  assert.match(page, /if \(!isAdmin\(me\)\) redirect\('\/reconciliation'\)/);
  assert.match(read('app/(app)/reconciliation/page.tsx'), /href=\{`\/reconciliation\/payments\/\$\{p\.id\}`\}[^>]*>Change<\/Link>/);
  assert.match(read('supabase/tests/payment_change.sql'), /PAY-10 AC1: the three boxes are paid/);
});

test('PAY-10 AC2: the payment is matched to the ticked boxes oldest first; what is over or short is shown before saving', () => {
  const short = matchPreview(100000, boxes);
  assert.deepEqual([...short.per.values()], [67922, 32078, 0]);
  assert.equal(short.short, 99508);
  const over = matchPreview(150000, boxes.slice(0, 2));
  assert.equal(over.notMatched, 20863);
  const f = read('app/(app)/reconciliation/payments/[id]/ChangePaymentForm.tsx');
  assert.match(f, /will not be matched to a box/);
  assert.match(f, /will still be left to pay/);
  assert.match(f, /The payment exactly pays the/);
});

test('PAY-10 AC3: refused without an amount, date or method; a settled month needs a reason; admins only; in the Audit log', () => {
  const base = { amount: '5', amountGbp: '', paidOn: '2026-12-14', method: 'Wise', reference: '', notes: '', reason: '', items: [] };
  assert.deepEqual(parsePaymentChange({ ...base, amount: '0' }, false), { error: 'Enter the amount paid.' });
  assert.deepEqual(parsePaymentChange({ ...base, paidOn: '' }, false), { error: 'Enter the date paid.' });
  assert.deepEqual(parsePaymentChange({ ...base, method: '' }, false), { error: 'Choose how it was paid.' });
  assert.deepEqual(parsePaymentChange(base, true), { error: 'This payment is in a settled month: give a reason for the change.' });
  assert.match(migration, /if not is_admin\(\) then raise exception 'Only an admin can change a payment\.'/);
  assert.match(migration, /set_config\('app\.edit_reason'/);
  assert.match(read('supabase/tests/payment_change.sql'), /PAY-10 AC3: changes are in the Audit log/);
});

// ---------------------------------------------------------------- PAY-11 how a box was paid
const d = { payment_id: 1, on_this_box: 61215, payment_amount: 199508, currency: 'INR', amount_gbp: 1760, fx_rate: 113.3, paid_on: '2026-12-14',
  method: 'Wise', reference: '123456', other_boxes: 'FBA15MZVZFY6, FBA15MZVTYXM', boxes_paid: 3 };

test('PAY-11 AC1: a paid box\'s page shows how it was paid: method, transaction number, date, £, and the whole payment', () => {
  assert.equal(paidHow(d), 'Wise · ref 123456 · 14 Dec 2026');
  assert.equal(paidHow({ method: null, reference: null, paid_on: null }), 'Method not recorded · no reference');
  assert.equal(paidShare(d), '₹61,215 of one payment of ₹1,99,508, which also paid FBA15MZVZFY6, FBA15MZVTYXM');
  assert.equal(paidShare({ ...d, on_this_box: 199508, boxes_paid: 1, other_boxes: null }), '₹1,99,508 paid');
  const b = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(b, /Paid by \{d\.method \?\? 'a payment'\}/);
  assert.match(b, /Transaction <b className="tabular-nums">\{d\.reference\}<\/b>/);
  assert.match(b, /no transaction number recorded/);
  assert.match(b, /border-2 border-emerald-300/, 'it stands out');
  assert.match(migration, /create view v_box_payment_details/);
  assert.match(read('supabase/tests/payment_change.sql'), /PAY-11 AC1/);
});

test('PAY-11 AC2: Reconciliation shows how each box was paid under its Paid label', () => {
  const r = read('app/(app)/reconciliation/page.tsx');
  assert.match(r, /from\('v_box_payment_details'\)/);
  assert.match(r, /\{paidHow\(d\)\}/);
  assert.match(r, /\{paidShare\(d\)\}/);
});

test('PAY-11 AC3: Purchases shows the method and reference beside a box\'s Paid label', () => {
  const p = read('app/(app)/purchases/page.tsx');
  assert.match(p, /<BoxPayChip p=\{boxPay\.get\(g\.shipment\.id\)!\} how=\{paidHowOf\.get\(g\.shipment\.id\)\} \/>/);
  assert.match(p, /paidHowOf\.set\(d\.shipment_id/);
});

test('PAY-10..11: guide, requirements and the SQL update', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PAY-10', 'PAY-11']) { assert.match(r, new RegExp(`\\| ${id} \\|`)); assert.match(r, new RegExp(`### ${id}`)); assert.match(g, new RegExp(id)); }
  assert.ok(read('supabase/updates/2026-12-22_payment_change_details.sql').includes('create view v_box_payment_details'));
});
