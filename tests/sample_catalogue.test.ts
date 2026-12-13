// Sample catalogue (21 Dec 2026, test only): categories and variants filled in so PRD-23..PRD-26 can be seen; undone exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const load = readFileSync('supabase/sample/load-sample-catalogue.sql', 'utf8');
const del = readFileSync('supabase/sample/delete-sample-catalogue.sql', 'utf8');

test('Sample catalogue: gives a category to parents without one and adds lettered sample variants, each recorded', () => {
  assert.match(load, /where p\.active and p\.variant_of is null and p\.product_category_id is null/);
  assert.match(load, /'Other \/ Miscellaneous'/);
  assert.match(load, /insert into sample_catalogue \(product_id, kind, category_id\) select id, 'category'/);
  assert.match(load, /\('Pack of 2', 2, 1\), \('Pack of 3', 3, 2\), \('Gift wrapped', null, 3\)/);
  assert.match(load, /insert into sample_catalogue \(product_id, kind\) values \(new_id, 'variant'\)/);
  assert.match(load, /raise exception 'The sample catalogue is already loaded/);
  assert.doesNotMatch(load, /\bdelete from\b/i);
  assert.doesNotMatch(load, /cae_code\s*=/, 'the CAE IDs are given by the database');
});

test('Sample catalogue: the delete removes the sample variants, restarts their letters and clears only categories still as given', () => {
  assert.match(del, /delete from products where id in \(select product_id from sample_catalogue where kind = 'variant'\)/);
  assert.doesNotMatch(load + del, /create temp table/, 'the Supabase editor may run each statement on its own connection');
  assert.match(del, /set next_variant_seq = coalesce\(\(select max\(variant_seq\)/);
  assert.match(del, /and p\.product_category_id = s\.category_id/);
  assert.match(del, /drop table sample_catalogue;/);
});

test('Sample catalogue is never a migration', () => {
  for (const f of readdirSync('supabase/migrations')) assert.doesNotMatch(readFileSync(`supabase/migrations/${f}`, 'utf8'), /sample_catalogue/);
  assert.doesNotMatch(readFileSync('supabase/setup.sql', 'utf8'), /sample_catalogue/);
  assert.match(readFileSync('docs/how-it-works.md', 'utf8'), /load-sample-catalogue\.sql/);
});
