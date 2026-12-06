// PRD-10: products are always chosen from the catalogue; creating one (New purchase, Product margins) first says so.

/** The notice before a product is created: it goes into the catalogue, with its CAE ID. */
export const createNotice = (name: string, code: string) => `This will create "${name.trim()}" in the product catalogue with ID ${code}. Continue?`;

export interface CatalogueHit { id: number; name: string; parent_name?: string | null; cae_code: string; fnsku: string | null; asin: string | null }

/** PRD-15 AC1: what was typed ranks the catalogue: a CAE ID that matches, then names starting with it, then parents starting with it,
 *  then names or parents with a word starting with it, then the rest (CAE ID order within each). */
export function rankHits<T extends { name: string; parent_name?: string | null; cae_code: string }>(hits: T[], typed: string): T[] {
  const t = typed.trim().toLowerCase();
  const word = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.startsWith(t));
  const rank = (h: T) => {
    const name = h.name.toLowerCase(), parent = (h.parent_name ?? '').toLowerCase(), code = h.cae_code.toLowerCase();
    if (code === t || code.replace('cae-', '').replace(/^0+/, '') === t.replace(/^cae-?/, '').replace(/^0+/, '')) return 0;
    if (name.startsWith(t)) return 1;
    if (parent.startsWith(t)) return 2;
    if (word(name) || word(parent)) return 3;
    return 4;
  };
  const seen = new Set<string>();
  return hits.filter((h) => (seen.has(h.cae_code) ? false : (seen.add(h.cae_code), true)))
    .map((h) => ({ h, r: rank(h) })).sort((a, b) => a.r - b.r || a.h.cae_code.localeCompare(b.h.cae_code)).map((x) => x.h);
}

/** PRD-18 AC1: the parents already used, one each (ignoring capitals and spaces, keeping the first spelling), those starting with what
 *  was typed first, then alphabetical; with how many products each has. */
export function rankParents(parents: (string | null)[], typed: string, limit = 8): { parent: string; products: number }[] {
  const t = typed.trim().toLowerCase();
  const by = new Map<string, { parent: string; products: number }>();
  for (const p of parents) {
    const name = (p ?? '').trim();
    if (!name || !name.toLowerCase().includes(t)) continue;
    const k = name.toLowerCase().replace(/\s+/g, ' ');
    const o = by.get(k) ?? { parent: name, products: 0 };
    o.products += 1; by.set(k, o);
  }
  return [...by.values()].sort((a, b) => Number(!a.parent.toLowerCase().startsWith(t)) - Number(!b.parent.toLowerCase().startsWith(t)) || a.parent.localeCompare(b.parent)).slice(0, limit);
}
