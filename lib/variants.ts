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
