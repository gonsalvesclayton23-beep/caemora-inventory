// SUP-12/SUP-13: suppliers in the app, and the supplier catalogue.
export const SUPPLIER_KINDS = [
  { key: 'manufacturer', label: 'Manufacturer' }, { key: 'supplier', label: 'Supplier / wholesaler' }, { key: 'courier', label: 'Courier' },
  { key: 'india_partner', label: 'Indian partner' }, { key: 'alibaba', label: 'Alibaba seller' }, { key: 'other', label: 'Other' },
] as const;
export const SUPPLIER_COUNTRIES = [{ key: 'IN', label: 'India' }, { key: 'CN', label: 'China' }, { key: 'GB', label: 'United Kingdom' }] as const;
export const kindLabel = (k: string) => SUPPLIER_KINDS.find((x) => x.key === k)?.label ?? k;

/** SUP-13 AC3: kinds of paperwork kept against a supplier. */
export const DOC_TYPES = [
  { key: 'contract', label: 'Contract / agreement' }, { key: 'rate_card', label: 'Rate card' }, { key: 'price_list', label: 'Price list' },
  { key: 'certificate', label: 'Certificate / licence' }, { key: 'tax', label: 'GST / VAT certificate' }, { key: 'bank', label: 'Bank details' },
  { key: 'other', label: 'Other' },
] as const;
export const docTypeLabel = (k: string) => DOC_TYPES.find((x) => x.key === k)?.label ?? k;

/** SUP-13 AC5: a courier delivers the goods; it isn't who we buy from, so it isn't offered as the seller on New purchase. */
export const purchaseVendors = <T extends { kind: string }>(vendors: T[]) => vendors.filter((v) => v.kind !== 'courier');

export const DETAIL_FIELDS = ['contact_name', 'phone', 'email', 'website', 'address', 'city', 'postcode', 'tax_no', 'company_no',
  'specialities', 'payment_terms', 'min_order'] as const;
type Detail = (typeof DETAIL_FIELDS)[number];

export interface SupplierInput extends Partial<Record<Detail, string>> {
  name: string; kind: string; country: string; default_currency: string; aliases: string; notes: string;
  lead_time_days?: string; courier_vendor_id?: string;
}
export type SupplierRow = {
  name: string; kind: string; country: string | null; default_currency: 'INR' | 'GBP'; aliases: string[]; notes: string | null;
  lead_time_days: number | null; courier_vendor_id: number | null;
} & Record<Detail, string | null>;

/** SUP-12 AC1 / SUP-13 AC2: a new or edited supplier: a name, a known type, a 2-letter country and £ or ₹; other names comma-separated;
 *  optional details (blank = none), a lead time of 0–365 whole days and a valid email. */
export function validateSupplier(v: SupplierInput): { row: SupplierRow } | { error: string } {
  const name = v.name.replace(/\s+/g, ' ').trim();
  if (!name) return { error: 'Enter the supplier\'s name.' };
  if (!SUPPLIER_KINDS.some((k) => k.key === v.kind)) return { error: 'Choose the type of supplier.' };
  const country = v.country.trim().toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) return { error: 'The country is a 2-letter code, e.g. IN, CN or GB.' };
  if (v.default_currency !== 'INR' && v.default_currency !== 'GBP') return { error: 'Choose ₹ or £.' };
  const aliases = [...new Set(v.aliases.split(',').map((a) => a.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  const details = Object.fromEntries(DETAIL_FIELDS.map((f) => [f, (v[f] ?? '').replace(/[ \t]+/g, ' ').trim() || null])) as Record<Detail, string | null>;
  if (details.email) {
    details.email = details.email.toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.email)) return { error: 'Enter a valid email address, or leave it blank.' };
  }
  const lt = (v.lead_time_days ?? '').trim();
  if (lt && (!/^\d+$/.test(lt) || Number(lt) > 365)) return { error: 'The lead time is a whole number of days, 0 to 365.' };
  const courier = (v.courier_vendor_id ?? '').trim();
  return { row: { name, kind: v.kind, country: country || null, default_currency: v.default_currency, aliases, notes: v.notes.trim() || null,
    ...details, lead_time_days: lt ? Number(lt) : null, courier_vendor_id: courier ? Number(courier) : null } };
}

/** The form values for an existing supplier row. */
export function supplierInput(v: Record<string, any>): SupplierInput {
  return {
    name: v.name, kind: v.kind, country: v.country ?? '', default_currency: v.default_currency, aliases: (v.aliases ?? []).join(', '), notes: v.notes ?? '',
    ...Object.fromEntries(DETAIL_FIELDS.map((f) => [f, v[f] ?? ''])),
    lead_time_days: v.lead_time_days == null ? '' : String(v.lead_time_days), courier_vendor_id: v.courier_vendor_id == null ? '' : String(v.courier_vendor_id),
  };
}

// ---------------------------------------------------------------- SUP-15 (24 Dec 2026): suppliers by where they are

export const COUNTRY_FLAG: Record<string, string> = { IN: '🇮🇳', CN: '🇨🇳', GB: '🇬🇧' };
export interface SupplierRegion { key: string; label: string; flag: string; count: number; lines: number; kinds: [string, number][] }

/** SUP-15 AC1: India, China and the UK (always, even with none), then any other country, then "Country not set";
 *  each with its suppliers, their types (A–Z) and their purchase lines. */
export function supplierRegions(vendors: { id: number; country: string | null; kind: string }[], lines: Map<number, number>): SupplierRegion[] {
  const keys = [...SUPPLIER_COUNTRIES.map((c) => c.key as string)];
  for (const v of vendors) if (v.country && !keys.includes(v.country)) keys.push(v.country);
  if (vendors.some((v) => !v.country)) keys.push('');
  return keys.map((key) => {
    const mine = vendors.filter((v) => (v.country ?? '') === key);
    const kinds = new Map<string, number>();
    for (const v of mine) kinds.set(kindLabel(v.kind), (kinds.get(kindLabel(v.kind)) ?? 0) + 1);
    return {
      key, label: key ? SUPPLIER_COUNTRIES.find((c) => c.key === key)?.label ?? key : 'Country not set', flag: COUNTRY_FLAG[key] ?? '🌍',
      count: mine.length, lines: mine.reduce((t, v) => t + (lines.get(v.id) ?? 0), 0),
      kinds: [...kinds.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    };
  });
}
