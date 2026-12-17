// PRD-29 (24 Dec 2026): a product's cost and courier per unit are locked once entered; the super admin changes them,
// anyone else on the team asks for a change with a reason and it waits for the super admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f: string) => readFileSync(f, 'utf8');
const form = read('app/(app)/products/UnitCostForm.tsx');
const actions = read('app/(app)/products/actions.ts');
const table = read('app/(app)/products/CatalogueTable.tsx');
const page = read('app/(app)/products/[id]/page.tsx');
const changes = read('app/(app)/products/PriceChanges.tsx');
const sql = read('supabase/migrations/20261224000057_cost_lock_attendance.sql');

test('PRD-29 AC1: once entered, cost and courier show locked, not as boxes to type in', () => {
  assert.match(form, /export function LockedCost/);
  assert.match(form, /🔒/);
  assert.match(form, /Locked: only the super admin changes it/);
  // the catalogue and the product's page both show the locked figures
  assert.match(table, /<LockedCost /);
  assert.match(page, /<LockedCost /);
});

test('PRD-29 AC2: anyone else on the team asks for a change with a reason; it waits for the super admin', () => {
  assert.match(form, /Request a change/);
  assert.match(form, /name="reason"[^>]*required/);
  assert.match(actions, /rpc\('change_unit_costs'/);
  assert.match(actions, /Sent to the super admin for approval/);
  assert.match(sql, /use Request a change and give a reason/);
  // the reason is shown to the super admin beside the change
  assert.match(changes, /c\.reason/);
});

test('PRD-29 AC3: the super admin changes it straight away; a product with no figures yet is set by an admin', () => {
  assert.match(form, /superAdmin \? 'Change' : 'Request a change'/);
  assert.match(sql, /if not is_super_admin\(\) and \(before\.agreed_unit_price is not null or before\.agreed_courier_per_unit is not null\) and why is null/);
  assert.match(form, /!locked && admin/);
});
