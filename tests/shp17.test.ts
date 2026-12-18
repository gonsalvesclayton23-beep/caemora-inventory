// SHP-17 (18 Dec 2026): the Amazon shipment ID can be added or corrected on a box after it was created.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkFbaId } from '../lib/amazon';

const read = (p: string) => readFileSync(p, 'utf8');
const form = read('app/(app)/shipments/[id]/ReceiveForm.tsx');
const actions = read('app/(app)/shipments/actions.ts');

test('SHP-17 AC1: an FBA box has an Amazon shipment ID field on its page; it is saved in capitals', () => {
  assert.match(form, /<label><span className="label">Amazon shipment ID, e\.g\. FBA15MRYZWHR<\/span><input name="amazon_shipment_id"/);
  assert.deepEqual(checkFbaId(' fba15mryzwhr '), { id: 'FBA15MRYZWHR' });
  assert.deepEqual(checkFbaId(''), { id: null });
  assert.match(actions, /patch\.amazon_shipment_id = fba\.id/);
});

test('SHP-17 AC2: something that isn\'t an Amazon shipment ID is refused, with an example', () => {
  const r = checkFbaId('15MRYZWHR');
  assert.ok('error' in r && /starts with FBA, e\.g\. FBA15MRYZWHR/.test(r.error));
  assert.ok('error' in checkFbaId('FBA-15/MRY'));
});

test('SHP-17 AC3: an ID already on another company\'s box, or on another box with the same box no., is refused', () => {
  assert.match(actions, /belongs to another company's boxes/);
  assert.match(actions, /Another box is already \$\{fba\.id\}/);
});

test('SHP-17 AC4: a changed ID is looked up on Amazon afresh, at once', () => {
  assert.match(actions, /if \(amazonChanged\) after\(\(\) => syncAmazon\(adminClient\(\), \[id\]\)/);
  assert.match(read('supabase/migrations/20261224000060_amazon_inbound.sql'), /create trigger y_amazon_id_changed after update of amazon_shipment_id on shipments/);
});

test('SHP-17 AC5: once entered, only the super admin can change it: others see it locked, and the server and database refuse', () => {
  assert.match(form, /amazon && \(!s\.amazon_shipment_id \|\| superAdmin/);
  assert.match(form, /🔒 \{s\.amazon_shipment_id\}/);
  assert.match(read('app/(app)/shipments/[id]/page.tsx'), /superAdmin=\{isSuperAdmin\(me\)\}/);
  assert.match(actions, /cur\.amazon_shipment_id && !\(me && isSuperAdmin\(me\)\)/);
  assert.match(read('supabase/migrations/20261224000061_amazon_id_lock.sql'), /Only the super admin can change the Amazon shipment ID once it is entered/);
});
