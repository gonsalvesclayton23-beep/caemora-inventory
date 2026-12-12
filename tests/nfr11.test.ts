// NFR-11 (17 Dec 2026): pages are slow to open in India. The server and database are both in London; what costs India is
// each trip from India to London. The sign-in check in front of every page (the middleware, which Vercel can run near the
// visitor) no longer asks Supabase while the login is good for more than a minute, and pages visited in the last
// 30 seconds open from the browser's memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshSession } from '../lib/sessionCookie.ts';

const read = (f: string) => readFileSync(f, 'utf8');
const b64url = (s: string) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload: object) => `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify(payload))}.sig`;
const session = (exp: number) => JSON.stringify({ access_token: jwt({ sub: 'u1', exp }), refresh_token: 'r' });
const NOW = 1_800_000_000;
const name = 'sb-abcdefgh-auth-token';

test('NFR-11 AC1: a login good for more than a minute is let through without asking Supabase', () => {
  // the cookie as @supabase/ssr writes it (base64-…), plain JSON, and split over several cookies (.0, .1)
  const v = `base64-${b64url(session(NOW + 3600))}`;
  assert.equal(freshSession([{ name, value: v }], NOW), true);
  assert.equal(freshSession([{ name, value: session(NOW + 3600) }], NOW), true);
  assert.equal(freshSession([{ name: `${name}.1`, value: v.slice(40) }, { name: `${name}.0`, value: v.slice(0, 40) }], NOW), true, 'chunks in any order');
  const mw = read('lib/supabase/middleware.ts');
  assert.match(mw, /freshSession\(request\.cookies\.getAll\(\)/);
  assert.ok(mw.indexOf('freshSession(') < mw.indexOf('getClaims('), 'checked before Supabase is asked');
});

test('NFR-11 AC2: an expiring, missing or unreadable login is still checked (and refreshed) by Supabase', () => {
  assert.equal(freshSession([{ name, value: session(NOW + 30) }], NOW), false, 'under a minute left: refresh it');
  assert.equal(freshSession([{ name, value: session(NOW - 10) }], NOW), false);
  assert.equal(freshSession([], NOW), false);
  assert.equal(freshSession([{ name, value: 'base64-!!!' }], NOW), false);
  assert.equal(freshSession([{ name, value: JSON.stringify({ access_token: 'x.y.z' }) }], NOW), false);
  assert.equal(freshSession([{ name: 'other', value: session(NOW + 3600) }], NOW), false, 'only the Supabase login cookie counts');
  // every page still checks the login properly on the London server, and the database still checks every read
  assert.match(read('lib/auth.ts'), /getClaims\(\)/);
});

test('NFR-11 AC3: a page opened in the last 30 seconds opens straight from memory; saving still refreshes it', () => {
  assert.match(read('next.config.ts'), /staleTimes:\s*\{\s*dynamic:\s*30/);
  assert.match(read('app/(app)/purchases/actions.ts'), /revalidatePath/);
});

test('NFR-11 AC4: the server stays in London next to the database', () => {
  assert.deepEqual(JSON.parse(read('vercel.json')).regions, ['lhr1']);
});
