import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NAV } from '../lib/nav.ts';
import { caseLink } from '../lib/cases.ts';
import { fxDrop, fxNote, invoiceWarnings, payAmount, type LineCheck } from '../lib/payments.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- PRD-11: Products catalogue
test('PRD-11 AC1: "Products" is now "Products catalogue" (menu, page and title)', () => {
  assert.equal(NAV.find((n) => n.href === '/products')?.label, 'Products catalogue');
  const page = read('app/(app)/products/page.tsx');
  assert.match(page, /title: 'Products catalogue'/);
  assert.match(page, />Products catalogue</);
});

test('PRD-11 AC2: a "+ New product" button for admins and the India team, with the duplicate check and a CAE ID', () => {
  const page = read('app/(app)/products/page.tsx');
  assert.match(page, /isStaff\(me\) && <NewProductForm/);
  const form = read('app/(app)/products/NewProductForm.tsx');
  assert.match(form, /\+ New product/);
  assert.match(form, /createCatalogueProduct\(/);
  assert.match(form, /disabled=\{[^}]*pending/);
  // the fields are shared with every place a product is created (PRD-16)
  const fields = read('components/NewProductFields.tsx');
  assert.match(form, /<NewProductFields/);
  for (const f of ['name', 'company', 'fnsku', 'asin']) assert.match(fields, new RegExp(f), f);
  assert.match(form, /cae_code/);
});

// ---------------------------------------------------------------- PRD-12: price changes need the super admin
test('PRD-12 AC1/AC2: changing a rate card or a margin cost says it is waiting for the super admin', () => {
  assert.match(read('app/(app)/admin/actions.ts'), /price_change_requests/);
  assert.match(read('app/(app)/margins/actions.ts'), /price_change_requests/);
  assert.match(read('lib/payments.ts') + read('app/(app)/products/PriceChanges.tsx'), /waiting for the super admin/i);
});

test('PRD-12 AC3: the super admin approves or rejects on the Products catalogue and the margin page; the to-do links there', () => {
  const pc = read('app/(app)/products/PriceChanges.tsx');
  assert.match(pc, /decide_price_change|decidePriceChange/);
  assert.match(pc, /withdrawPriceChange/);
  assert.match(read('app/(app)/products/page.tsx'), /<PriceChanges/);
  assert.match(read('app/(app)/margins/[id]/page.tsx'), /<PriceChanges/);
  assert.equal(caseLink({ entity_type: 'products', entity_id: 5, shipment_id: null }), '/products#price-changes');
  assert.equal(caseLink({ entity_type: 'margin_products', entity_id: 7, shipment_id: null }), '/margins/7');
});

// ---------------------------------------------------------------- PAY-01..04
const line = (o: Partial<LineCheck>): LineCheck => ({
  line_id: 1, product_name: 'ENO', qty: 20, unit_price: 270, courier_per_unit: 100, prev_price: null, prev_courier: null, prev_invoice: null,
  increase_reason: null, short_qty: 0, defective_qty: 0, edits: 0, last_edit: null, worst_vs_usual_pct: null, boxes_without_courier_invoice: 0, ...o,
});

test('PAY-03 AC1: up is red, down is green, against the last purchase', () => {
  const w = invoiceWarnings([line({ prev_price: 260, prev_courier: 110, increase_reason: 'Price list Aug', prev_invoice: 'PE-9' })], 'INR');
  assert.deepEqual(w.map((x) => x.tone), ['red', 'green']);
  assert.equal(w[0].text, 'ENO: price up from ₹260 to ₹270 (+₹10 a unit, +₹200 on 20 units; was PE-9). Reason given: Price list Aug');
  assert.equal(w[1].text, 'ENO: courier down from ₹110 to ₹100 (−₹10 a unit)');
  assert.deepEqual(invoiceWarnings([line({ prev_price: 270, prev_courier: 100 })], 'INR'), [], 'same as last time: nothing to say');
});

test('PAY-03 AC2: edits after entry, courier per kg above usual, no courier invoice, short or defective', () => {
  const w = invoiceWarnings([line({
    edits: 1, last_edit: { by: 'Tanvi', at: '2027-08-04T10:00:00Z', price: [260, 270], courier: [100, 100], qty: [20, 20] },
    worst_vs_usual_pct: 32.5, boxes_without_courier_invoice: 1, short_qty: 2, defective_qty: 1,
  })], 'INR');
  assert.deepEqual(w.map((x) => [x.tone, x.text]), [
    ['red', 'ENO: changed after it was entered (1 edit), last by Tanvi on 4 Aug 2027: price ₹260 → ₹270'],
    ['amber', 'ENO: its box\'s courier per kg is 32.5% above usual'],
    ['amber', 'ENO: no courier invoice uploaded for its box yet'],
    ['amber', 'ENO: 2 short and 1 defective on arrival'],
  ]);
  assert.equal(invoiceWarnings([line({ worst_vs_usual_pct: 10 })], 'INR').length, 0, 'within 20% of usual');
});

test('PAY-04 AC1: the invoice in £ at the rate it was entered on, and at today\'s', () => {
  assert.deepEqual(fxNote({ currency: 'INR', total: 8600, gbp_at_entry: 67.19, rate_at_entry: 128, rate_today: 120, gbp_today: 71.67 }),
    { tone: 'red', text: 'Entered at ₹128.00/£: £67.19. At today\'s ₹120.00/£: £71.67 (+£4.48)' });
  assert.equal(fxNote({ currency: 'INR', total: 1000, gbp_at_entry: 8, rate_at_entry: 125, rate_today: 130, gbp_today: 7.69 })?.tone, 'green');
  assert.equal(fxNote({ currency: 'GBP', total: 100, gbp_at_entry: 100, rate_at_entry: null, rate_today: 120, gbp_today: 100 }), null);
});

test('PAY-02 AC1/AC2: the amount pre-fills: ticked invoices (opening, invoice) or the month\'s balance (closing)', () => {
  const inv = [{ invoice_key: 'A', left_to_pay: 7400 }, { invoice_key: 'B', left_to_pay: 1440 }, { invoice_key: 'C', left_to_pay: 0 }];
  assert.equal(payAmount('opening', inv, ['A', 'B'], null), 8840);
  assert.equal(payAmount('other', inv, ['B'], null), 1440);
  assert.equal(payAmount('closing', inv, [], 2500), 2500);
  const page = read('app/(app)/reconciliation/pay/page.tsx');
  // PAY-07 (11 Dec 2026) replaced the opening / closing choice with one list of unpaid boxes; payAmount above is unchanged
  for (const s of [/isAdmin\(me\)/, /v_payable_portions/, /v_invoice_line_checks/]) assert.match(page, s);
  const form = read('app/(app)/reconciliation/pay/PayForm.tsx');
  assert.match(form, /record_payment|recordPayment/);
  assert.match(form, /disabled=\{[^}]*pending/);
  assert.match(read('app/(app)/reconciliation/pay/actions.ts'), /warnings_seen/);
});

test('PAY-01 AC1: Paid / Part paid / Unpaid per invoice for those who see money; a Pay supplier link', () => {
  assert.match(read('app/(app)/reconciliation/page.tsx'), /href="\/reconciliation\/pay"/);
  assert.match(read('app/(app)/suppliers/[id]/page.tsx'), /\/reconciliation\/pay\?vendor=\$\{/);
  const purchases = read('app/(app)/purchases/page.tsx');
  assert.match(purchases, /v_supplier_invoices/);
  assert.match(purchases, /canViewMoney|can_view_money|isAdmin\(me\) \|\| me\.role === 'viewer'/);
});

// ---------------------------------------------------------------- FX-01/FX-02
test('FX-02 AC1: products whose margin was worked out at a higher rate, with landed cost and profit then and now', () => {
  const rows = fxDrop([
    { id: 1, name: 'ENO', fxRate: 128, landedThen: 3.0, landedNow: 3.2, profitThen: 2.0, profitNow: 1.8 },
    { id: 2, name: 'Soap', fxRate: 121, landedThen: 1, landedNow: 1.01, profitThen: 1, profitNow: 0.99 },
    { id: 3, name: 'Glue', fxRate: 128, landedThen: 0, landedNow: 0, profitThen: null, profitNow: null },
  ], 120, 2);
  assert.deepEqual(rows.map((r) => [r.name, r.dropPct]), [['ENO', 6.3], ['Glue', 6.3]]);
  assert.equal(rows[0].profitChange, -0.2);
  const page = read('app/(app)/margins/page.tsx');
  assert.match(page, /fxDrop\(/);
  assert.match(page, /fx_drop_alert_pct/);
});

test('FX-01 AC1: the dashboard shows the rate-drop warning to admins', () => {
  const dash = read('app/(app)/page.tsx');
  assert.match(dash, /fx_rate_drop/);
});

test('PRD-11/12, PAY, FX: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['PRD-11', 'PRD-12', 'PAY-01', 'PAY-02', 'PAY-03', 'PAY-04', 'FX-01', 'FX-02']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(g, new RegExp(id), id); }
  assert.ok(existsSync('supabase/updates/2026-12-08_payments_fx_approvals.sql'));
});
