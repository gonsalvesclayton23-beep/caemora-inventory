// PRD-22: a product sold in packs (Pack of 2, 3 …). Each pack is its own catalogue product (own CAE ID, ASIN/FNSKU, margin line)
// linked to the single product it is made from.
import type { UnitCosts } from './productCost';

/** "Colgate floss - Pack of 3" (a "(pack of 1)" on the single product's name is dropped). */
export function variantName(base: string, n: number): string {
  return `${base.replace(/\s*[(\[]?\s*pack of 1\s*[)\]]?\s*$/i, '').trim()} - Pack of ${n}`;
}

/** A new pack starts at N × the single product's agreed cost and courier (edited afterwards like any product). */
export function variantCosts(base: { agreed_unit_price: number | string | null; agreed_price_currency: string; agreed_courier_per_unit: number | string | null; agreed_courier_currency: string }, n: number): UnitCosts {
  const x = (v: number | string | null) => (v == null ? 0 : Math.round(Number(v) * n * 10000) / 10000);
  return {
    agreed_unit_price: x(base.agreed_unit_price), agreed_price_currency: base.agreed_price_currency as UnitCosts['agreed_price_currency'],
    agreed_courier_per_unit: x(base.agreed_courier_per_unit), agreed_courier_currency: base.agreed_courier_currency as UnitCosts['agreed_courier_currency'],
    agreed_courier_from: null,
  };
}

export function parsePackSize(raw: string): { n: number } | { error: string } {
  const n = Number(String(raw).trim());
  if (!Number.isInteger(n) || n < 2 || n > 100) return { error: 'A pack is 2 to 100 of the single product.' };
  return { n };
}

/** Catalogue order: each pack straight after its single product, smallest pack first. A pack whose single product isn't listed stays in place. */
export function groupVariants<R extends { id: number; variant_of: number | null; pack_size: number | null }>(rows: R[]): R[] {
  const ids = new Set(rows.map((r) => r.id));
  const packs = new Map<number, R[]>();
  for (const r of rows) if (r.variant_of != null && ids.has(r.variant_of)) (packs.get(r.variant_of) ?? packs.set(r.variant_of, []).get(r.variant_of)!).push(r);
  const out: R[] = [];
  for (const r of rows) {
    if (r.variant_of != null && ids.has(r.variant_of)) continue;
    out.push(r, ...(packs.get(r.id) ?? []).sort((a, b) => (a.pack_size ?? 0) - (b.pack_size ?? 0)));
  }
  return out;
}

// ---------------------------------------------------------------- PRD-24 (21 Dec 2026): parent and variants
// A variant (a pack size, quantity, colour …) keeps its parent's CAE ID with a letter: CAE-00001-A, -B, -C … in the order added.
// The letters are given by the database and never reused (a discontinued or removed variant keeps its letter).

/** 1 → A … 26 → Z, 27 → AA, 28 → AB … (the same as the database's variant_letters). */
export function variantLetters(n: number): string {
  let s = '';
  for (let k = Math.floor(n); k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
}

/** A variant's CAE ID: its parent's with the letter for its place (a preview: the database gives the real one). */
export const variantCode = (parentCode: string, seq: number) => `${parentCode}-${variantLetters(seq)}`;

/** The variant's own name: "Pack of 2", "Blue", "500 ml" (1 to 60 characters). */
export function parseVariantLabel(raw: string): { label: string } | { error: string } {
  const label = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!label) return { error: 'Name the variant (e.g. Pack of 2, Blue, 500 ml).' };
  if (label.length > 60) return { error: 'A variant name is at most 60 characters.' };
  return { label };
}

/** The number of single units in a variant named like "Pack of 3", "3 pack", "3-pack", "x3", "3 x", "Set of 3"; otherwise null. */
export function packFromLabel(label: string): number | null {
  const m = label.trim().match(/^(?:pack|set|box|bundle|case)\s+of\s+(\d+)$|^(\d+)\s*-?\s*(?:pack|pk|x)$|^x\s*(\d+)$/i);
  const n = m ? Number(m[1] ?? m[2] ?? m[3]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : null;
}

/** The variants typed on New product ("Pack of 2, Pack of 3" or one per line): trimmed, each once. */
export function parseVariantList(raw: string): { labels: string[] } | { error: string } {
  const labels: string[] = [];
  for (const part of String(raw ?? '').split(/[,\n]/)) {
    if (!part.trim()) continue;
    const r = parseVariantLabel(part);
    if ('error' in r) return r;
    if (!labels.some((l) => l.toLowerCase() === r.label.toLowerCase())) labels.push(r.label);
  }
  return { labels };
}

/** A new variant's name: the parent's name and the variant ("Pilot G2 pen - Pack of 10"). */
export const variantProductName = (parentName: string, label: string) =>
  `${parentName.replace(/\s*[(\[]?\s*pack of 1\s*[)\]]?\s*$/i, '').trim()} - ${label}`;

/** A new variant starts at the parent's cost and courier, times the pack size when it is a pack (edited afterwards like any product). */
export const variantStartCosts = (parent: Parameters<typeof variantCosts>[0], label: string, packSize?: number | null) =>
  variantCosts(parent, packSize ?? packFromLabel(label) ?? 1);

/** PRD-26: the catalogue as parents with their variants under them (in letter order). A variant whose parent isn't in the list
 *  (switched off, or not matching a search) is shown on its own. */
export function catalogueTree<R extends { id: number; variant_of: number | null; variant_seq?: number | null }>(rows: R[]): { row: R; variants: R[] }[] {
  const ids = new Set(rows.map((r) => r.id));
  const kids = new Map<number, R[]>();
  for (const r of rows) if (r.variant_of != null && ids.has(r.variant_of)) (kids.get(r.variant_of) ?? kids.set(r.variant_of, []).get(r.variant_of)!).push(r);
  return rows.filter((r) => r.variant_of == null || !ids.has(r.variant_of))
    .map((row) => ({ row, variants: (kids.get(row.id) ?? []).sort((a, b) => (a.variant_seq ?? 0) - (b.variant_seq ?? 0)) }));
}

/** PRD-27: a variant's CAE ID is its parent's with a letter (CAE-00001-A), so it can be told apart anywhere the ID is shown. */
export const isVariantCode = (code: string | null | undefined) => /^CAE-\d{5}-[A-Z]+$/.test(String(code ?? ''));

/** PRD-27: the amber used for variants everywhere (row, badge, CAE ID). */
export const VARIANT_ROW = 'bg-amber-50 dark:bg-amber-950/30 border-l-4 border-l-amber-400 dark:border-l-amber-600';
export const VARIANT_BADGE = 'rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 dark:bg-amber-900/50 dark:text-amber-200 dark:ring-amber-700';
