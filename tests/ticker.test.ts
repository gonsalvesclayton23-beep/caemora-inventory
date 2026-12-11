// DSH-05 (28 Nov 2026): a moving ticker of the four companies on the dashboard; "My cases" leaves the dashboard
// (cases stay on the Cases tab, with the badge on the menu).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { TICKER_COMPANIES } from '../lib/ticker.ts';

const dashboard = readFileSync('app/(app)/page.tsx', 'utf8');
const ticker = readFileSync('components/CompanyTicker.tsx', 'utf8');

// Changed by DSH-11 (11 Dec 2026): Goenche and ARC now have logos, and Goasales, Gentech and Al Store were added.
test('DSH-05 AC1: the ticker starts with the companies (Caemora and YouDent logos first)', () => {
  assert.deepEqual(TICKER_COMPANIES.slice(0, 2).map((c) => [c.code, c.logo]), [['CMR', '/logos/caemora.png'], ['YD', '/logos/youdent.png']]);
  for (const c of TICKER_COMPANIES) if (c.logo) assert.ok(existsSync(`public${c.logo}`), c.logo);
  assert.match(dashboard, /<CompanyTicker/);
});

test('DSH-05 AC2: it keeps moving in a loop, pauses on hover, and stays still for people who turn off motion', () => {
  assert.match(ticker, /animation:\s*cims-ticker/);
  assert.match(ticker, /infinite/);
  assert.match(ticker, /:hover[^{]*\{[^}]*animation-play-state:\s*paused/);
  assert.match(ticker, /prefers-reduced-motion:\s*reduce[^{]*\{[^}]*\{[^}]*animation:\s*none/);
});

test('DSH-05 AC3: "My cases" is no longer on the dashboard; the Cases tab keeps its badge', () => {
  assert.doesNotMatch(dashboard, /myCasesLabel|v_my_cases/);
  assert.match(readFileSync('app/(app)/layout.tsx', 'utf8'), /v_my_cases[\s\S]*badge\(n\.href\)/);
});

// Changed by DSH-11 (11 Dec 2026): Amazon, eBay and OnBuy now use the logos Clayton supplied.
test('DSH-07 AC1: the ticker also shows the platforms: Amazon, eBay, Shopify, Etsy, OnBuy and TikTok', async () => {
  const { TICKER_PLATFORMS } = await import('../lib/ticker.ts');
  assert.deepEqual(TICKER_PLATFORMS.map((p) => p.name), ['Amazon', 'eBay', 'Shopify', 'Etsy', 'OnBuy', 'TikTok']);
  for (const p of TICKER_PLATFORMS) if (p.logo) assert.ok(existsSync(`public${p.logo}`), p.logo);
  assert.match(ticker, /TICKER_PLATFORMS/);
});

// ---------------------------------------------------------------- DSH-11: new logos, three more companies
test('DSH-11 AC1: companies: Caemora and YouDent unchanged; Goenche and ARC UK G with their new logos; Goasales, Gentech and Al Store added with theirs', () => {
  assert.deepEqual(TICKER_COMPANIES.map((c) => [c.code, c.logo ?? null]), [
    ['CMR', '/logos/caemora.png'], ['YD', '/logos/youdent.png'], ['GOE', '/logos/goenche.png'], ['ARC', '/logos/arc.png'],
    ['GOA', '/logos/goasales.png'], ['GEN', '/logos/gentech.png'], ['ALS', '/logos/alstore.png'],
  ]);
  for (const c of TICKER_COMPANIES) assert.ok(existsSync(`public${c.logo}`), c.name);
});

test('DSH-11 AC2: Amazon, eBay and OnBuy use the supplied logos (the old eBay icon is gone); Shopify, Etsy and TikTok unchanged', async () => {
  const { TICKER_PLATFORMS } = await import('../lib/ticker.ts');
  assert.deepEqual(TICKER_PLATFORMS.map((p) => [p.name, p.logo ?? null, !!p.withName]), [
    ['Amazon', '/logos/platforms/amazon.png', false], ['eBay', '/logos/platforms/ebay.png', false],
    ['Shopify', '/logos/platforms/shopify.svg', true], ['Etsy', '/logos/platforms/etsy.svg', true],
    ['OnBuy', '/logos/platforms/onbuy.png', false], ['TikTok', '/logos/platforms/tiktok.svg', true],
  ]);
  for (const p of TICKER_PLATFORMS) assert.ok(existsSync(`public${p.logo}`), p.name);
  assert.ok(!existsSync('public/logos/platforms/ebay.svg'));
  const g = readFileSync('docs/how-it-works.md', 'utf8'), r = readFileSync('docs/requirements.md', 'utf8');
  assert.match(r, /\| DSH-11 \|/); assert.match(r, /### DSH-11/); assert.match(g, /DSH-11/);
});

