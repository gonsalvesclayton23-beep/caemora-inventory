// Sample data (11 Dec 2026, test only): the delete file must remove every kind of row the load file adds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const load = readFileSync('supabase/sample/load-sample-data.sql', 'utf8');
const del = readFileSync('supabase/sample/delete-sample-data.sql', 'utf8');

test('Sample data: every table the load adds to is recorded in sample_rows and deleted by the delete file', () => {
  const tables = [...new Set([...load.matchAll(/insert into sample_rows (?:values \('|select ')(\w+)'/g)].map((m) => m[1]))];
  assert.deepEqual(tables.sort(), ['company_sales', 'loss_reimbursements', 'losses', 'margin_lines', 'margin_products', 'purchase_lines', 'return_parts', 'returns', 'shipment_items', 'shipments']);
  for (const t of tables) assert.match(del, new RegExp(`delete from ${t} where (id|margin_product_id) in \\(select id from _s where tbl = '`), `${t} is deleted`);
  assert.match(del, /drop table sample_rows;/);
});

test('Sample data: the load never replaces existing rows and leaves daily dispatch alone', () => {
  assert.doesNotMatch(load, /\bupdate (company_sales|margin_lines|margin_products|shipments|purchase_lines|returns|losses)\b/);
  assert.doesNotMatch(load, /on conflict[^;]*do update/i);
  assert.doesNotMatch(load, /daily_dispatch/i);
  assert.match(load, /where not exists \(select 1 from company_sales s where s\.company_code = b\.code and s\.month = m\.m\)/);
  assert.match(load, /raise exception 'Sample data is already loaded/);
});

test('Sample data is never a migration', () => {
  for (const f of readdirSync('supabase/migrations')) assert.doesNotMatch(readFileSync(`supabase/migrations/${f}`, 'utf8'), /sample_rows/);
  assert.doesNotMatch(readFileSync('supabase/setup.sql', 'utf8'), /sample_rows/);
});
