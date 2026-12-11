// NFR-07: every page opens in under 1 second.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

test('NFR-07 AC1: the app server runs in London, next to the Supabase database (eu-west-2)', () => {
  const v = JSON.parse(read('vercel.json'));
  assert.deepEqual(v.regions, ['lhr1']);
});

test('NFR-07 AC2: the login is checked once and the profile read once per page open', () => {
  const mw = read('lib/supabase/middleware.ts');
  assert.doesNotMatch(mw, /from\('profiles'\)/, 'the middleware no longer reads the profile');
  assert.match(mw, /getClaims\(\)/, 'the middleware checks the login without a second trip when it can');
  assert.match(read('lib/auth.ts'), /getProfile = cache\(/);
  assert.match(read('lib/data.ts'), /referenceData = cache\(/, 'companies, suppliers and months are read once per page');
  // DSP-01 still holds: the Dispatch check moved into the layout, which already has the profile
  const layout = read('app/(app)/layout.tsx');
  assert.match(layout, /dispatchMayOpen\(/);
  assert.match(layout, /redirect\('\/'\)/);
});

// Tightened by NFR-10 (11 Dec 2026): the dashboard's figures are read in one round (DashboardData), see dsh12_nfr10.test.ts.
test('NFR-07 AC3: the dashboard reads its data at the same time, in at most 2 rounds', () => {
  const page = read('app/(app)/page.tsx');
  const body = page.slice(page.indexOf('async function DashboardData'));
  const top = body.slice(0, body.indexOf('return ('));
  const awaits = top.match(/\bawait\b/g) ?? [];
  assert.ok(awaits.length <= 3, `the dashboard waits ${awaits.length} times before drawing (createClient + 2 rounds allowed)`);
});

test('NFR-07 AC4: pages run the daily checks only if they are due today', () => {
  for (const p of ['app/(app)/page.tsx', 'app/(app)/dispatch/page.tsx', 'app/(app)/inventory/data.ts']) {
    const s = read(p);
    assert.match(s, /refresh_daily_checks_if_due/, p);
    assert.doesNotMatch(s, /rpc\('refresh_daily_checks'/, p);
  }
  // the daily job and changing the days in Admin still check at once
  assert.match(read('app/api/cron/fx/route.ts'), /rpc\('refresh_daily_checks'/);
  assert.match(read('app/(app)/dispatch/actions.ts'), /rpc\('refresh_daily_checks'/);
});

test('NFR-07 AC5: every screen shows its frame and a loading outline straight away', () => {
  assert.ok(existsSync('app/(app)/loading.tsx'));
  const l = read('app/(app)/loading.tsx');
  assert.match(l, /role="status"/);
  assert.match(l, /animate-pulse/, 'an outline of the page, not just a spinner');
  // the layout (menu) never waits on a page's data
  assert.doesNotMatch(read('app/(app)/layout.tsx'), /referenceData|rpc\(/);
});
