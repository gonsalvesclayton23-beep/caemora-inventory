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

/** PRD-21 AC1: every parent in the catalogue once (ignoring capitals and spaces, first spelling kept), A–Z, with its number of products. */
export function listParents(parents: (string | null)[]): { parent: string; products: number }[] {
  return rankParents(parents, '', Infinity).sort((a, b) => a.parent.localeCompare(b.parent));
}

/** PRD-21: a parent compared ignoring capitals, spaces, punctuation and a plural "s" ("Toys" = "toy", "Electronics" = "electronic"). */
export const parentKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?<=.{2})s$/, '');

const distance = (a: string, b: string) => {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
};

/** PRD-21 AC2: a new parent typed in: the existing one it is the same as, and those it is close to (one contains the other, or a typo or two). */
export function parentMatches<P extends { parent: string }>(parents: P[], typed: string): { exact: P | null; similar: P[] } {
  const k = parentKey(typed);
  if (!k) return { exact: null, similar: [] };
  const exact = parents.find((p) => parentKey(p.parent) === k) ?? null;
  if (exact) return { exact, similar: [] };
  const similar = parents.filter((p) => {
    const q = parentKey(p.parent);
    return (k.length >= 3 && (q.includes(k) || k.includes(q))) || (k.length >= 4 && distance(k, q) <= (k.length >= 7 ? 2 : 1));
  });
  return { exact: null, similar: similar.slice(0, 6) };
}

/** MRG-29 AC1: the catalogue products that have no margin line yet, in CAE ID order. */
export function withoutMarginLine<P extends { id: number; cae_code: string | null }>(products: P[], linked: (number | null)[]): P[] {
  const have = new Set(linked.filter((x): x is number => x != null));
  return products.filter((p) => !have.has(p.id)).sort((a, b) => String(a.cae_code ?? '').localeCompare(String(b.cae_code ?? '')));
}
