// ROLE-01: a super admin above admin. Only the super admin changes logins and overrides the monthly ₹/£ rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canViewMoney, isAdmin, isSuperAdmin, ROLE_LABEL, type Profile } from '../lib/auth.ts';

const p = (role: string) => ({ id: 'x', full_name: 'X', role, active: true, email: null, error: null }) as Profile;
const read = (f: string) => readFileSync(f, 'utf8');

test('ROLE-01 AC1: the super admin has every admin right', () => {
  assert.equal(isAdmin(p('super_admin')), true);
  assert.equal(canViewMoney(p('super_admin')), true);
  assert.equal(isSuperAdmin(p('super_admin')), true);
  assert.equal(isSuperAdmin(p('admin')), false);
  assert.equal(isAdmin(p('admin')), true);
});

test('ROLE-01 AC5: the role reads "Super admin"; roles in order of rank', () => {
  assert.equal(ROLE_LABEL.super_admin, 'Super admin');
  assert.deepEqual(Object.keys(ROLE_LABEL), ['super_admin', 'admin', 'data_entry', 'viewer', 'dispatch']);
  assert.match(read('app/(app)/layout.tsx'), /ROLE_LABEL\[me\.role\]/);
});

test('ROLE-01 AC5: admins see the users and the monthly rates read-only; only the super admin gets Save', () => {
  const page = read('app/(app)/admin/page.tsx');
  assert.match(page, /<UserRow[^>]*canEdit=\{isSuperAdmin\(me\)\}/);
  assert.match(page, /<FxRow[^>]*canEdit=\{isSuperAdmin\(me\)\}/);
  const forms = read('app/(app)/admin/forms.tsx');
  // a second super admin cannot be made, so it is never offered in the role list
  assert.doesNotMatch(forms, /<option value="super_admin">/);
});

test('ROLE-01 AC2/AC4: a refused change says why instead of looking saved', () => {
  const a = read('app/(app)/admin/actions.ts');
  assert.match(a, /Only the super admin can change logins/);
  assert.match(a, /Only the super admin can override the monthly rate/);
});

test('ROLE-01 AC1: the super admin can be given cases like an admin', () => {
  for (const f of ['app/(app)/issues/TodoView.tsx', 'app/(app)/cases/[id]/page.tsx'])
    assert.match(read(f), /'super_admin'/, f);
});
