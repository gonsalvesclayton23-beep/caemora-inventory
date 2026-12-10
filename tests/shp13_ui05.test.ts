import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxBreakdown } from '../lib/boxflow.ts';
import { navActive } from '../lib/nav.ts';

const read = (f: string) => readFileSync(f, 'utf8');

// ---------------------------------------------------------------- SHP-13: what the box cost, product by product
test('SHP-13 AC1: each product in the box shows units, product cost per unit and total, courier per unit and total, and the line total', () => {
  const lines = [
    { product_name: 'Colgate Gentle Enamel Expert (4)', invoice_no: null, currency: 'INR', units: 10, unit_price: 20, courier_per_unit: 49.5, paid: 0 },
    { product_name: 'uni-ball UB-157-RB pen 0.7mm', invoice_no: 'PE-1', currency: 'INR', units: 10, unit_price: 0, courier_per_unit: 49.5, paid: 100 },
  ];
  const b = boxBreakdown(lines);
  assert.equal(b.length, 1);
  assert.equal(b[0].currency, 'INR');
  assert.deepEqual(b[0].lines.map((l) => [l.units, l.goods, l.courier, l.value, l.left]), [[10, 200, 495, 695, 695], [10, 0, 495, 495, 395]]);
  assert.deepEqual(b[0].total, { units: 20, goods: 200, courier: 990, value: 1190, paid: 100, left: 1090 });
});

test('SHP-13 AC2: ₹ and £ products are kept apart, each with its own total', () => {
  const b = boxBreakdown([
    { product_name: 'A', invoice_no: null, currency: 'INR', units: 2, unit_price: 100, courier_per_unit: 10, paid: 0 },
    { product_name: 'B', invoice_no: null, currency: 'GBP', units: 3, unit_price: 1.5, courier_per_unit: 0.25, paid: 0 },
  ]);
  assert.deepEqual(b.map((x) => [x.currency, x.total.value]), [['INR', 220], ['GBP', 5.25]]);
});

test('SHP-13 AC3: the box page shows the Cost breakdown to those who can see money', () => {
  const p = read('app/(app)/shipments/[id]/page.tsx');
  assert.match(p, /canViewMoney\(me\) \? supabase\.from\('v_payable_portions'\)/);
  assert.match(p, /Cost breakdown/);
  for (const h of ['Product cost / unit', 'Product cost', 'Courier / unit', 'Courier', 'Total', 'Paid', 'Left to pay']) assert.match(p, new RegExp(`<th[^>]*>${h.replace('/', '\\/')}</th>`), h);
});

// ---------------------------------------------------------------- UI-05: the tab you are on stands out
test('UI-05 AC1: the menu item for the page you are on is marked, including pages inside it', () => {
  assert.equal(navActive('/shipments/285', '/shipments'), true);
  assert.equal(navActive('/shipments', '/shipments'), true);
  assert.equal(navActive('/inventory/levels', '/inventory'), true);
  assert.equal(navActive('/', '/'), true);
  assert.equal(navActive('/shipments', '/'), false, 'Dashboard is only marked on the dashboard');
  assert.equal(navActive('/sales', '/salesx'), false);
  assert.equal(navActive('/purchasesx', '/purchases'), false);
});

test('UI-05 AC2: the side menu and phone tab bar highlight it (darker background, bold, coloured bar)', () => {
  const l = read('app/(app)/layout.tsx'), n = read('components/NavLinks.tsx');
  assert.match(l, /<NavLinks /);
  assert.match(n, /usePathname\(\)/);
  assert.match(n, /aria-current=\{on \? 'page' : undefined\}/);
  assert.match(n, /bg-indigo-600 font-semibold text-white/);
});

test('SHP-13 / UI-05: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['SHP-13', 'UI-05']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
