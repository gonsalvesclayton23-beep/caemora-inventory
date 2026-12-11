import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(p, 'utf8');

// ---------------------------------------------------------------- DSH-12: flags on the clocks
test('DSH-12 AC1: the UK clock shows the UK flag and the India clock the India flag', () => {
  const c = read('components/Clocks.tsx');
  assert.match(c, /label: 'UK', tz: UK_TZ, Flag: UkFlag/);
  assert.match(c, /label: 'India', tz: INDIA_TZ, Flag: IndiaFlag/);
  assert.match(c, /<c\.Flag /);
  const f = read('components/Flags.tsx');
  assert.match(f, /export function UkFlag/); assert.match(f, /aria-label="UK flag"/);
  assert.match(f, /export function IndiaFlag/); assert.match(f, /aria-label="India flag"/);
  assert.match(f, /#012169/, 'Union Jack blue'); assert.match(f, /#C8102E/, 'Union Jack red');
  assert.match(f, /#FF9933/, 'saffron'); assert.match(f, /#138808/, 'green'); assert.match(f, /#000080/, 'Ashoka Chakra navy');
});

test('DSH-12 AC2: drawn in the page (not emoji, which Windows shows as letters)', () => {
  assert.doesNotMatch(read('components/Clocks.tsx') + read('components/Flags.tsx'), /🇬🇧|🇮🇳/u);
  assert.match(read('components/Flags.tsx'), /<svg /);
});

// ---------------------------------------------------------------- NFR-10: dashboard in under a second
test('NFR-10 AC1: the login is checked without a trip to Supabase where it can be (getClaims), then the profile read once', () => {
  const a = read('lib/auth.ts');
  assert.match(a, /auth\.getClaims\(\)/);
  assert.doesNotMatch(a, /auth\.getUser\(\)/);
});

test('NFR-10 AC2: the menu badge is read at the same time as the profile, not after it', () => {
  assert.match(read('app/(app)/layout.tsx'), /await Promise\.all\(\[\s*getProfile\(\),\s*\(await createClient\(\)\)\.from\('v_my_cases'\)/);
});

test('NFR-10 AC3: the top of the dashboard (title, clocks, quote, ticker) is drawn at once; the figures stream in after', () => {
  const p = read('app/(app)/page.tsx');
  const shell = p.slice(p.indexOf('export default function Dashboard'), p.indexOf('async function DashboardData'));
  assert.doesNotMatch(shell, /\bawait\b/, 'the top waits for nothing');
  assert.match(shell, /<Clocks \/>/); assert.match(shell, /<CompanyTicker \/>/);
  assert.match(shell, /<Suspense fallback=\{<DashboardSkeleton \/>\}><DashboardData/);
});

test('NFR-10 AC4: all the dashboard figures are read in one round; the daily checks run after the page is sent', () => {
  const p = read('app/(app)/page.tsx');
  const body = p.slice(p.indexOf('async function DashboardData'));
  const top = body.slice(0, body.indexOf('return ('));
  assert.equal((top.match(/\bawait\b/g) ?? []).length, 2, 'createClient + one round');
  assert.match(p, /after\(Promise\.resolve\(supabase\.rpc\('refresh_daily_checks_if_due'/);
  assert.match(top, /meP\.then\(/, 'the role-dependent reads start as soon as the profile is known, alongside the rest');
});

test('DSH-12 / NFR-10: guide and requirements', () => {
  const g = read('docs/how-it-works.md'), r = read('docs/requirements.md');
  for (const id of ['DSH-12', 'NFR-10']) { assert.match(r, new RegExp(`\\| ${id} \\|`), id); assert.match(r, new RegExp(`### ${id}`), id); assert.match(g, new RegExp(id), id); }
});
