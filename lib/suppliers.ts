// SUP-12: suppliers in the app.
export const SUPPLIER_KINDS = [
  { key: 'supplier', label: 'Supplier' }, { key: 'india_partner', label: 'Indian partner' },
  { key: 'alibaba', label: 'Alibaba seller' }, { key: 'other', label: 'Other' },
] as const;
export const SUPPLIER_COUNTRIES = [{ key: 'IN', label: 'India' }, { key: 'CN', label: 'China' }, { key: 'GB', label: 'United Kingdom' }] as const;
export const kindLabel = (k: string) => SUPPLIER_KINDS.find((x) => x.key === k)?.label ?? k;

export interface SupplierInput { name: string; kind: string; country: string; default_currency: string; aliases: string; notes: string }

/** SUP-12 AC1: a new or edited supplier: a name, a known type, a 2-letter country and £ or ₹; other names comma-separated. */
export function validateSupplier(v: SupplierInput): { row: { name: string; kind: string; country: string | null; default_currency: 'INR' | 'GBP'; aliases: string[]; notes: string | null } } | { error: string } {
  const name = v.name.replace(/\s+/g, ' ').trim();
  if (!name) return { error: 'Enter the supplier\'s name.' };
  if (!SUPPLIER_KINDS.some((k) => k.key === v.kind)) return { error: 'Choose the type of supplier.' };
  const country = v.country.trim().toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) return { error: 'The country is a 2-letter code, e.g. IN, CN or GB.' };
  if (v.default_currency !== 'INR' && v.default_currency !== 'GBP') return { error: 'Choose ₹ or £.' };
  const aliases = [...new Set(v.aliases.split(',').map((a) => a.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  return { row: { name, kind: v.kind, country: country || null, default_currency: v.default_currency, aliases, notes: v.notes.trim() || null } };
}
